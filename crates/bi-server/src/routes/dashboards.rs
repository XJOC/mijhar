//! `GET /dashboards/:id` requires both folder and source access.
//! A builder also reads the questions of its cards and what is
//! locked for them, and the SQL of the databases they use. Shared metrics
//! expose only their display settings on the dashboard, even to admins.

#[path = "admin/widgets/metric_view.rs"]
mod metric_view;

use axum::Json;
use axum::extract::State;
use axum::response::{IntoResponse, Response};
use bi_store::models::{User, Widget};
use bi_store::repos::locks::DashboardLocks;
use bi_store::repos::recent_views::Kind;
use bi_store::repos::{alerts, locks, tabs, widgets};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::rbac::content::ContentAccess;
use crate::rbac::locks::{Lock, card_locked, delete_lock, edit_lock, filters_locked};
use crate::rbac::{self, Reader};
use crate::routes::access::{grants_and_folders, open_dashboard};
use crate::routes::admin::dashboards::DashboardBody;
use crate::routes::admin::tabs::TabBody;
use crate::routes::admin::widgets::WidgetBody;
use crate::routes::board_links::Links;
use crate::routes::input::{PathParams, QueryParams};
use crate::routes::me;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct DashboardView {
    #[serde(flatten)]
    dashboard: DashboardBody,
    can_build: bool,
    /// Why a builder may not change it, or delete it; both `null` for an
    /// admin and for whoever does not build here.
    lock: Option<Lock>,
    delete_lock: Option<Lock>,
    /// The saved filters are not the builder's to change or remove; `false`
    /// for an admin and for whoever does not build here.
    filters_locked: bool,
    tabs: Vec<TabBody>,
    widgets: Vec<WidgetBody>,
}

/// `?peek=1` reads the dashboard without noting it as opened, for the browse
/// pages that rename or move a dashboard on the user's behalf. Any other value
/// is refused, like every malformed parameter.
#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct OpenParams {
    peek: Option<Peek>,
}

#[derive(Debug, Clone, Copy, Deserialize)]
enum Peek {
    #[serde(rename = "1")]
    On,
}

pub async fn get(
    browser: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    QueryParams(params): QueryParams<OpenParams>,
) -> Result<Response, AppError> {
    let response = page(&state.pool, &browser.user, id).await?;
    if params.peek.is_some() {
        return browser.deliver(&state.pool, response).await;
    }
    let user_id = browser.user.id;
    let pool = state.pool.clone();
    let visit = async move {
        me::note_view(&state, user_id, Kind::Dashboard, &id.to_string()).await;
    };
    browser
        .deliver_with_completion(&pool, response, Some(visit))
        .await
}

async fn authorized_widgets(
    pool: &SqlitePool,
    id: i64,
    reader: Reader,
    content: &ContentAccess,
) -> Result<Vec<Widget>, AppError> {
    // The builder definitions are for whoever may edit the cards: for anyone
    // else the column is not read at all.
    let widgets = if reader == Reader::Viewer {
        widgets::list(pool, id).await?
    } else {
        widgets::list_with_builder(pool, id).await?
    };
    if widgets
        .iter()
        .filter_map(|w| w.question.as_ref())
        .any(|q| !content.question(q.id))
    {
        return Err(AppError::Forbidden);
    }
    Ok(widgets)
}

async fn page(pool: &SqlitePool, user: &User, id: i64) -> Result<Response, AppError> {
    let (perms, access) = grants_and_folders(pool, user.role, user.id).await?;
    let dashboard = open_dashboard(pool, &access, id).await?;
    let content = ContentAccess::load(pool, user.role, &perms).await?;
    if !content.dashboard(id) {
        return Err(AppError::Forbidden);
    }
    let reader = rbac::reader(user.role, &access, dashboard.folder_id);
    let reads_sql = |database| rbac::reads_sql(user.role, &perms, reader, database);
    let tabs = tabs::list(pool, id).await?;
    let widgets = authorized_widgets(pool, id, reader, &content).await?;
    let metrics = metric_view::linked_cards(pool, id, &widgets).await?;
    // What locks a builder out is read for a builder alone.
    let set = if reader == Reader::Builder {
        locks::of_dashboard(pool, id).await?
    } else {
        DashboardLocks::default()
    };
    // One query for the whole board, and only for the admin who sees them.
    let counts = if reader == Reader::Admin {
        alerts::counts_for_dashboard(pool, id).await?
    } else {
        Vec::new()
    };
    let mut links = Links::new(pool, &access, &content);
    links.watch(&dashboard);
    let mut cards = Vec::with_capacity(widgets.len());
    for mut widget in widgets {
        let body = if metrics.contains(&widget.id) {
            WidgetBody::shared_metric(widget)
        } else {
            let sql = reads_sql(widget.project_id);
            let sees = |folder_id| access.sees(folder_id);
            let link = links.visible(&dashboard, &mut widget).await;
            WidgetBody::new(widget, reader, sql, sees).with_board_link(link)
        };
        cards.push(match reader {
            Reader::Admin => body.with_alerts(&counts),
            Reader::Builder => {
                let locked = card_locked(user.role, &set, body.id());
                body.with_lock(locked)
            }
            Reader::Viewer => body,
        });
    }
    let view = DashboardView {
        dashboard: DashboardBody::new(dashboard, |id| reads_sql(Some(id))),
        can_build: reader != Reader::Viewer,
        lock: edit_lock(user.role, &set),
        delete_lock: delete_lock(user.role, &set),
        filters_locked: filters_locked(user.role, &perms, &set),
        tabs: tabs.into_iter().map(TabBody::from).collect(),
        widgets: cards,
    };
    Ok(links.protect(Json(view).into_response()))
}

#[cfg(test)]
#[path = "field_dashboard_tests.rs"]
mod field_dashboard_tests;

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use serde_json::json;
    use sqlx::SqlitePool;

    use crate::test_support::{self, call, fixtures, signed_in};

    /// A dashboard in folder "A" of project "alpha" with widgets at positions
    /// 2, 0 and 1, and a second folder "B". Returns (project, a, b, dashboard).
    async fn seed(pool: &SqlitePool, active: bool) -> (i64, i64, i64, i64) {
        let project = fixtures::project(pool, "alpha", active).await;
        let a = fixtures::folder(pool, "A", 0).await;
        let b = fixtures::folder(pool, "B", 1).await;
        let dashboard = fixtures::dashboard(pool, a.id, "Revenue").await;
        for (title, position) in [("third", 2), ("first", 0), ("second", 1)] {
            fixtures::widget(pool, dashboard.id, project.id, title, position).await;
        }
        (project.id, a.id, b.id, dashboard.id)
    }

    #[tokio::test]
    async fn viewer_gets_widgets_in_order_without_sql() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (_project, a, _b, dashboard) = seed(&state.pool, true).await;
        fixtures::grant_folder(&state.pool, viewer.id, a).await;

        let uri = format!("/api/v1/dashboards/{dashboard}");
        let sent = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["title"], json!("Revenue"));
        assert_eq!(sent.body["folder_id"], json!(a));
        assert!(sent.body.get("layout").is_none());
        let widgets = sent.body["widgets"].as_array().unwrap();
        let titles: Vec<_> = widgets.iter().map(|w| w["title"].clone()).collect();
        assert_eq!(titles, [json!("first"), json!("second"), json!("third")]);
        assert!(widgets.iter().all(|w| w.get("sql_query").is_none()));
        let keys: Vec<_> = widgets[0].as_object().unwrap().keys().cloned().collect();
        assert_eq!(
            keys,
            [
                "body",
                "chart_type",
                "col",
                "dashboard_id",
                "height",
                "id",
                "position",
                "project_id",
                "question",
                "row",
                "rows",
                "tab_id",
                "title",
                "visual_config",
                "width"
            ]
        );
    }

    #[tokio::test]
    async fn height_reads_back_as_written() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "alpha", true).await;
        let folder = fixtures::folder(&state.pool, "A", 0).await;
        let dashboard = json!({
            "folder_id": folder.id, "title": "Revenue", "description": "",
            "filters": []
        });
        let sent = call(
            &state,
            Method::POST,
            "/api/v1/admin/dashboards",
            &cookie,
            Some(dashboard),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);
        let id = sent.body["id"].as_i64().unwrap();
        let widget = json!({
            "dashboard_id": id, "title": "Orders", "chart_type": "table", "sql_query": "SELECT 1",
            "visual_config": { "x": null, "y": [] }, "position": 0, "width": 4, "height": 3,
            "project_id": project.id
        });
        let sent = call(
            &state,
            Method::POST,
            "/api/v1/admin/widgets",
            &cookie,
            Some(widget),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);

        let uri = format!("/api/v1/dashboards/{id}");
        let sent = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["widgets"][0]["height"], json!(3));
    }

    #[tokio::test]
    async fn admin_gets_the_sql() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (_project, _a, _b, dashboard) = seed(&state.pool, false).await;
        let uri = format!("/api/v1/dashboards/{dashboard}");
        let sent = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        let widgets = sent.body["widgets"].as_array().unwrap();
        assert!(widgets.iter().all(|w| w["sql_query"] == json!("SELECT 1")));
    }

    #[tokio::test]
    async fn folder_not_allowed_is_forbidden() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (_project, _a, b, dashboard) = seed(&state.pool, true).await;
        fixtures::grant_folder(&state.pool, viewer.id, b).await;
        let uri = format!("/api/v1/dashboards/{dashboard}");
        let sent = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert_eq!(sent.body, json!({ "code": "forbidden" }));

        let sent = call(&state, Method::GET, "/api/v1/dashboards/999", &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn a_database_that_is_off_does_not_hide_the_board() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (_project, a, _b, dashboard) = seed(&state.pool, false).await;
        fixtures::grant_folder(&state.pool, viewer.id, a).await;
        let uri = format!("/api/v1/dashboards/{dashboard}");
        let sent = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["widgets"].as_array().unwrap().len(), 3);
    }
}
