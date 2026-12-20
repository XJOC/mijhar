use axum::body::Body;
use axum::response::Response;
use bi_store::StoreError;
use bi_store::folder_tree::FolderTree;
use bi_store::json_fields::{BoardLink, Click};
use bi_store::models::{Dashboard, Widget};
use bi_store::repos::folders;
use bi_store::repos::widgets::WidgetInput;
use bi_store::widget_rules::visual_config_fits;
use futures_util::{TryStreamExt, stream};
use sqlx::SqlitePool;
use tokio::sync::OnceCell;

use crate::error::AppError;
use crate::rbac::FolderAccess;
use crate::rbac::content::ContentAccess;
use crate::routes::access::open_dashboard;
use crate::routes::build::BuildUser;
use crate::routes::input::require;

/// The additional folder tree is needed only for cards with links.
pub(in crate::routes) struct Links<'a> {
    pool: &'a SqlitePool,
    folders: &'a FolderAccess,
    content: &'a ContentAccess,
    tree: OnceCell<FolderTree>,
    // At most one pair per card plus the board itself. No titles or queries.
    locations: Vec<[i64; 2]>,
}

impl<'a> Links<'a> {
    pub(in crate::routes) fn new(
        pool: &'a SqlitePool,
        folders: &'a FolderAccess,
        content: &'a ContentAccess,
    ) -> Self {
        Self {
            pool,
            folders,
            content,
            tree: OnceCell::new(),
            locations: Vec::new(),
        }
    }

    async fn checked(&self, source: &Dashboard, link: &BoardLink) -> Result<Dashboard, AppError> {
        if !self.folders.sees(source.folder_id) || !self.content.dashboard(source.id) {
            return Err(AppError::Forbidden);
        }
        require(source.id != link.dashboard_id)?;
        // Protected dependencies include placed questions and filter queries.
        // An unavailable target must not reveal whether it exists.
        if !self.content.dashboard(link.dashboard_id) {
            return Err(StoreError::NotFound.into());
        }
        let target = match open_dashboard(self.pool, self.folders, link.dashboard_id).await {
            Err(AppError::Forbidden) => return Err(StoreError::NotFound.into()),
            found => found?,
        };
        // A dependent list on a protected board cannot provide the proof
        // required by the data routes, even for an administrator.
        if [source, &target].into_iter().any(|board| {
            self.content.protected_dashboard(board.id)
                && board
                    .filters
                    .iter()
                    .any(|filter| filter.depends_on.is_some())
        }) {
            return Err(StoreError::NotFound.into());
        }
        let tree = self
            .tree
            .get_or_try_init(|| folders::tree(self.pool))
            .await?;
        let root = |id| {
            tree.project_of(id)
                .filter(|folder| folder.parent_id.is_none())
                .map(|folder| folder.id)
                .ok_or(StoreError::NotFound)
        };
        if root(source.folder_id)? != root(target.folder_id)? {
            return Err(StoreError::NotFound.into());
        }
        super::mapping(link, &source.filters, &target.filters)?;
        Ok(target)
    }

    async fn card(&self, source: &Dashboard, widget: &Widget) -> Result<Dashboard, AppError> {
        let visual = &widget.visual_config;
        let link = visual.board_link.as_ref().ok_or(StoreError::NotFound)?;
        require(
            widget.dashboard_id == source.id
                && widget.question.is_none()
                && visual_config_fits(widget.chart_type, visual),
        )?;
        self.checked(source, link).await
    }

    /// A stale link must leave the local card and its other actions usable.
    pub(in crate::routes) async fn visible(
        &mut self,
        source: &Dashboard,
        widget: &mut Widget,
    ) -> Option<BoardLink> {
        widget.visual_config.board_link.as_ref()?;
        let target = self.card(source, widget).await.ok()?;
        self.watch(&target);
        widget.visual_config.board_link.take()
    }

    /// Re-read after commit, without widening a receipt on a concurrent grant.
    pub(in crate::routes) async fn saved_link(
        &mut self,
        writer: &BuildUser,
        user: &BuildUser,
        widget: &mut Widget,
    ) -> Option<BoardLink> {
        widget.visual_config.board_link.as_ref()?;
        if writer.perms() != user.perms() {
            return None;
        }
        let source = open_dashboard(self.pool, self.folders, widget.dashboard_id)
            .await
            .ok()?;
        let target = self.card(&source, widget).await.ok()?;
        if !writer.access().sees(target.folder_id) {
            return None;
        }
        self.watch(&source);
        self.watch(&target);
        widget.visual_config.board_link.take()
    }

    pub(in crate::routes) fn watch(&mut self, board: &Dashboard) {
        self.locations.push([board.id, board.folder_id]);
    }

    /// BrowserAccess rechecks the session and grants on every chunk. Moving
    /// or trashing a dashboard without protected sources need not advance
    /// that revision, so confirm all locations before releasing the JSON.
    pub(in crate::routes) fn protect(self, response: Response) -> Response {
        let locations = self.locations;
        if locations.is_empty() {
            return response;
        }
        let pool = self.pool.clone();
        response.map(|body| {
            let checked = stream::once(async move {
                let expected = serde_json::to_string(&locations).map_err(axum::Error::new)?;
                let changed: bool = sqlx::query_scalar(
                    "SELECT EXISTS (
                        SELECT 1 FROM json_each(?) AS e
                        LEFT JOIN dashboards d
                          ON d.id = (e.value ->> 0) AND d.folder_id = (e.value ->> 1)
                        WHERE d.id IS NULL
                    )",
                )
                .bind(expected)
                .fetch_one(&pool)
                .await
                .map_err(axum::Error::new)?;
                if changed {
                    return Err(axum::Error::new(std::io::Error::other("access ended")));
                }
                Ok(body.into_data_stream())
            });
            Body::from_stream(checked.try_flatten())
        })
    }
}

pub(super) async fn destination(
    pool: &SqlitePool,
    access: &FolderAccess,
    content: &ContentAccess,
    source: &Dashboard,
    widget: &Widget,
) -> Result<Dashboard, AppError> {
    if widget.visual_config.click == Some(Click::Off) {
        return Err(StoreError::NotFound.into());
    }
    Links::new(pool, access, content).card(source, widget).await
}

pub(in crate::routes) async fn check_save(
    pool: &SqlitePool,
    user: &BuildUser,
    source: &Dashboard,
    input: &WidgetInput,
) -> Result<Option<Dashboard>, AppError> {
    let Some(link) = &input.visual_config.board_link else {
        return Ok(None);
    };
    let content = ContentAccess::load(pool, user.user.role, user.perms()).await?;
    let target = Links::new(pool, user.access(), &content)
        .checked(source, link)
        .await?;
    Ok(Some(target))
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::json_fields::VisualConfig;
    use bi_store::models::{ChartType, Role};
    use bi_store::repos::questions::{self, QuestionInput};

    use super::*;
    use crate::rbac::Reader;
    use crate::routes::access::grants_and_folders;
    use crate::routes::admin::widgets::WidgetBody;
    use crate::test_support::{self, fixtures};

    #[tokio::test]
    async fn a_saved_question_never_exposes_a_stored_board_link() {
        let (_dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let (_, admin) = test_support::signed_in(pool, "author@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        let folder = fixtures::folder(pool, "Library", 0).await;
        let fields = vec![fixtures::text_filter("private_destination")];
        let target = fixtures::dashboard_with_filters(pool, folder.id, fields).await;
        let input = QuestionInput {
            folder_id: folder.id,
            project_id: fixtures::project(pool, "orders", true).await.id,
            title: "Orders".into(),
            chart_type: ChartType::Bar,
            sql_query: "SELECT 'A' AS city, 1 AS total".into(),
            builder: None,
            rows_sql: None,
            visual_config: VisualConfig {
                x: Some("city".into()),
                y: vec!["total".into()],
                click: Some(Click::Auto),
                board_link: Some(BoardLink {
                    dashboard_id: target.id,
                    column: "city".into(),
                    target: "private_destination".into(),
                    filters: vec![],
                }),
                ..VisualConfig::default()
            },
            filters: vec![],
        };
        let question = questions::create(pool, &input).await.unwrap();
        assert!(question.visual_config.board_link.is_some());
        let uri = format!("/api/v1/questions/{}", question.id);
        let sent = test_support::call(&state, Method::GET, &uri, &admin, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
        let mut expected = input.visual_config;
        expected.board_link = None;
        assert_eq!(
            sent.body["visual_config"],
            serde_json::to_value(expected).unwrap()
        );
        assert!(!sent.body.to_string().contains("private_destination"));
    }

    #[tokio::test]
    async fn generic_bodies_hide_links_and_disabled_clicks_cannot_open() {
        let (_dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let user = fixtures::user(pool, "admin@example.test", "Admin", Role::Admin)
            .await
            .unwrap();
        let db = fixtures::project(pool, "orders", true).await;
        let root = fixtures::folder(pool, "Shop", 0).await;
        let source = fixtures::dashboard(pool, root.id, "Sales").await;
        let fields = vec![fixtures::text_filter("delivery")];
        let target = fixtures::dashboard_with_filters(pool, root.id, fields).await;
        let mut card = fixtures::widget(pool, source.id, db.id, "Orders", 0).await;
        card.visual_config.x = Some("city".into());
        card.visual_config.board_link = Some(BoardLink {
            dashboard_id: target.id,
            column: "city".into(),
            target: "delivery".into(),
            filters: vec![],
        });
        let (perms, access) = grants_and_folders(pool, user.role, user.id).await.unwrap();
        let content = ContentAccess::load(pool, user.role, &perms).await.unwrap();
        let opened = destination(pool, &access, &content, &source, &card)
            .await
            .unwrap();
        assert_eq!(opened.id, target.id);
        let mismatch = destination(pool, &access, &content, &target, &card).await;
        assert!(matches!(mismatch, Err(AppError::InvalidInput)));
        card.visual_config.click = Some(Click::Off);
        let disabled = destination(pool, &access, &content, &source, &card).await;
        assert!(matches!(
            disabled,
            Err(AppError::Store(StoreError::NotFound))
        ));
        let body = WidgetBody::new(card, Reader::Admin, true, |_| true);
        let json = serde_json::to_value(body).unwrap();
        assert!(json["visual_config"].get("board_link").is_none());
    }
}
