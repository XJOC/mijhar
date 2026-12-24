//! A card opened for a run: who may run it, the database it reads, and the
//! checks repeated after every wait.

use bi_engine::EngineError;
use bi_engine::source::ProjectSource;
use bi_engine::template::Variable;
use bi_store::StoreError;
use bi_store::json_fields::DashboardFilter;
use bi_store::models::{Dashboard, Project, Role, User, Widget, WidgetInFolder};
use bi_store::repos::{dashboards, projects, widgets};
use sha2::{Digest, Sha256};

use super::analytics::{self, Mode};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query;
use crate::query::cache::{self, Owner};
use crate::query::filters::{self, FilterValues};
use crate::query::slot::Slot;
use crate::rbac::FolderAccess;
use crate::rbac::content::ContentAccess;
use crate::routes::access::grants_and_folders;
use crate::routes::card::Card;
use crate::routes::filter_values::check_board;
use crate::state::AppState;

/// A widget the user may run, with what running it needs. The rows routes
/// open a card the same way.
pub(crate) struct Target {
    pub(crate) widget: Widget,
    /// The database the widget reads from.
    pub(crate) project_id: i64,
    pub(crate) source: ProjectSource,
    /// The dashboard's filters, the ones that take values.
    pub(crate) filters: Vec<DashboardFilter>,
    /// The filters of the card's saved question that the dashboard has none
    /// named as: variables without a value, so a variable added to a question
    /// does not break the dashboards that show it.
    unset: Vec<DashboardFilter>,
    pub(super) protected: bool,
    pub(super) definition: [u8; 32],
    pub(in crate::routes) linked: Option<[u8; 32]>,
    pub(super) public: bool,
    pub(super) mode: Mode,
}

impl Target {
    /// A widget on a dashboard the user does not see is `403`; one whose
    /// database is off is `project_inactive`.
    pub(in crate::routes) async fn open(
        state: &AppState,
        user: &User,
        id: i64,
    ) -> Result<Self, AppError> {
        let pool = &state.pool;
        let (perms, access) = grants_and_folders(pool, user.role, user.id).await?;
        let content = ContentAccess::load(pool, user.role, &perms).await?;
        Self::open_with(state, user.role, &access, &content, None, id).await
    }

    /// A workbook may only use placements still on the board it authorized.
    pub(in crate::routes) async fn open_with(
        state: &AppState,
        role: Role,
        access: &FolderAccess,
        content: &ContentAccess,
        expected_dashboard: Option<i64>,
        id: i64,
    ) -> Result<Self, AppError> {
        let card = Card::load(&state.pool, id).await?;
        let dashboard_id = card.found.widget.dashboard_id;
        if expected_dashboard.is_some_and(|expected| expected != dashboard_id)
            || card.found.folder_id != card.dashboard.folder_id
            || !content.dashboard(dashboard_id)
        {
            return Err(AppError::Forbidden);
        }
        card.check_run(role, access)?;
        let mut target = Self::from_card(state, &card).await?;
        target.protected = content.protected_dashboard(dashboard_id);
        target.linked = linked_scope(state, &card.dashboard).await?;
        Ok(target)
    }

    /// Alerts and reports have no signed viewer. Reports also probe the
    /// shared cache before unattended execution, so reject here first.
    pub(crate) async fn of(state: &AppState, card: &Card) -> Result<Self, AppError> {
        query::unattended::require_mail_card(&card.found.widget)?;
        // A report can hold a card loaded before an unprotected board edit.
        if widgets::get(&state.pool, card.found.widget.id).await? != card.found {
            return Err(AppError::Conflict);
        }
        let target = Self::from_card(state, card).await?;
        target.require_sql()?;
        Ok(target)
    }

    /// The target of a card whose permission was settled by the caller.
    /// A text card has no query. This comes after the permission check so
    /// a stranger learns nothing about the card.
    async fn from_card(state: &AppState, card: &Card) -> Result<Self, AppError> {
        if card.found.widget.chart_type.is_text() {
            return Err(AppError::InvalidInput);
        }
        let database = card.database()?;
        let source = query::runnable_source(state, database)?;
        let filters = card.dashboard.filters.clone();
        Self::new(state, &card.found, database, source, filters).await
    }

    async fn new(
        state: &AppState,
        found: &WidgetInFolder,
        project: &Project,
        mut source: ProjectSource,
        filters: Vec<DashboardFilter>,
    ) -> Result<Self, AppError> {
        let widget = &found.widget;
        let mode = analytics::prepare_widget(&state.pool, widget, &mut source).await?;
        let visual = &widget.visual_config;
        let definition = cache::definition(
            project,
            (
                widget.dashboard_id,
                widget.question.as_ref().map(|q| q.id),
                &widget.sql_query,
                visual.pivot_levels.as_ref().map(|_| visual),
                &filters,
                &found.question_filters,
            ),
        )?;
        let unset = found
            .question_filters
            .iter()
            .filter(|own| !filters.iter().any(|filter| filter.name == own.name))
            .cloned()
            .collect();
        Ok(Self {
            widget: found.widget.clone(),
            definition,
            project_id: project.id,
            source,
            filters,
            unset,
            protected: false,
            linked: None,
            public: false,
            mode,
        })
    }

    pub(crate) fn cache_values(&self, values: &FilterValues) -> Result<FilterValues, AppError> {
        self.require_sql()?;
        cache::widget_key(values, &self.definition)
    }

    pub(in crate::routes) fn signed_key(
        &self,
        user: &User,
        values: &FilterValues,
    ) -> Result<FilterValues, AppError> {
        let Some(scope) = self.linked else {
            return self.cache_values(values);
        };
        self.require_sql()?;
        let definition: [u8; 32] = Sha256::new()
            .chain_update(self.definition)
            .chain_update(scope)
            .chain_update(user.id.to_be_bytes())
            .chain_update(user.role_id.to_be_bytes())
            .finalize()
            .into();
        cache::widget_key(values, &definition)
    }

    // Reject unsupported selections before a cache lookup or a wait for
    // memory. Keep the same resolved dates through all subsequent checks.
    pub(in crate::routes) async fn checked_values(
        &self,
        state: &AppState,
        access: &BrowserAccess,
        values: &FilterValues,
    ) -> Result<FilterValues, AppError> {
        let values = self.resolve(state, values)?;
        self.check_filters(state, access, &values).await?;
        Ok(values)
    }

    pub(in crate::routes) async fn check_filters(
        &self,
        state: &AppState,
        access: &BrowserAccess,
        values: &FilterValues,
    ) -> Result<(), AppError> {
        let id = self.widget.dashboard_id;
        access.recheck(&state.pool).await?;
        check_board(state, &access.user, id, values).await?;
        // A check on a replacement board (including one just unlinked) cannot
        // authorize the old placement, rows SQL or database.
        let current = Card::load(&state.pool, self.widget.id).await?;
        if current.dashboard.id != id
            || linked_scope(state, &current.dashboard).await? != self.linked
        {
            return Err(AppError::Conflict);
        }
        if current.found.widget != self.widget
            || current.found.folder_id != current.dashboard.folder_id
        {
            return Err(AppError::Conflict);
        }
        if self.linked.is_some() || self.mode != Mode::Sql {
            let live = Self::from_card(state, &current).await?;
            if live.mode != self.mode || live.definition != self.definition {
                return Err(AppError::Conflict);
            }
        }
        access.recheck(&state.pool).await
    }

    pub(in crate::routes) async fn checked_slot(
        &self,
        state: &AppState,
        access: &BrowserAccess,
        values: &FilterValues,
    ) -> Result<Slot, AppError> {
        let slot = state.slots.take().await?;
        self.check_filters(state, access, values).await?;
        Ok(slot)
    }

    /// The variables of the card's SQL: the one way every run of a card builds
    /// them. `values` are the dashboard's filters' alone, so a value for a
    /// filter only the question has is refused like any unknown name.
    pub(crate) fn variables<'a>(
        &'a self,
        values: &'a FilterValues,
    ) -> Result<Vec<Variable<'a>>, AppError> {
        let mut vars = filters::variables(&self.filters, values)?;
        vars.extend(filters::without_values(&self.unset));
        Ok(vars)
    }

    /// A card of the dashboard a public link opens. There is no user and no
    /// permission check: the link is the permission its admin gave. A card
    /// that is missing or on another dashboard is the link's own not-found,
    /// so the answer does not tell which cards exist. An inactive project is
    /// `unavailable` rather than `project_inactive`, which is for admins.
    pub(in crate::routes) async fn open_public(
        state: &AppState,
        dashboard_id: i64,
        id: i64,
    ) -> Result<Self, AppError> {
        let pool = &state.pool;
        let found = match widgets::get(pool, id).await {
            Ok(found) if found.widget.dashboard_id == dashboard_id => found,
            Ok(_) | Err(StoreError::NotFound) => return Err(AppError::PublicLinkNotFound),
            Err(error) => return Err(error.into()),
        };
        if found.widget.chart_type.is_text() {
            return Err(AppError::InvalidInput);
        }
        let Some(project_id) = found.widget.project_id else {
            return Err(AppError::Internal("a query card names no database"));
        };
        let project = projects::get(pool, project_id).await?;
        let source = match query::runnable_source(state, &project) {
            Err(AppError::ProjectInactive) => return Err(EngineError::Unavailable.into()),
            other => other?,
        };
        let dashboard = dashboards::get(pool, dashboard_id).await?;
        let mut target = Self::new(state, &found, &project, source, dashboard.filters)
            .await
            .map_err(|_| AppError::PublicLinkNotFound)?;
        target
            .require_sql()
            .map_err(|_| AppError::PublicLinkNotFound)?;
        target.public = true;
        Ok(target)
    }

    /// `values` with the relative dates turned into dates, for the run and
    /// for its cache key. `execute` and the routes that read rows take what
    /// this returns, never the words the client sent.
    pub(crate) fn resolve(
        &self,
        state: &AppState,
        values: &FilterValues,
    ) -> Result<FilterValues, AppError> {
        let resolved = filters::resolve_today(state, &self.filters, values)?;
        // Public runs carry one map through both cache probes and the write.
        if self.public {
            self.cache_values(&resolved)
        } else {
            Ok(resolved)
        }
    }

    pub(crate) fn owner(&self) -> Owner {
        Owner {
            widget_id: self.widget.id,
            dashboard_id: self.widget.dashboard_id,
            project_id: self.project_id,
        }
    }
}

// The lists can live on a different database from the card. Neither a change
// there nor an edit to an unprotected board has to advance the access revision.
pub(in crate::routes) async fn linked_scope(
    state: &AppState,
    board: &Dashboard,
) -> Result<Option<[u8; 32]>, AppError> {
    let Some(child) = board.filters.iter().find(|f| f.depends_on.is_some()) else {
        return Ok(None);
    };
    let query = child.values_query.as_ref().ok_or(AppError::InvalidInput)?;
    let source = projects::get(&state.pool, query.project_id).await?;
    let scope = (
        board.id,
        board.folder_id,
        board.updated_at.to_string(),
        &board.filters,
        source.is_active,
    );
    cache::definition(&source, scope).map(Some)
}
