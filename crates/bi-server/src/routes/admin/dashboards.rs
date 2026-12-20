//! `/admin/dashboards`. The list is the workspace tree and the full read is
//! `GET /dashboards/:id`, so only writes live here. Saving a dashboard with
//! another `folder_id` moves it, even to a folder of another project. A
//! builder does all of it in the folders they build in (`routes::build`).

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use bi_store::StoreError;
use bi_store::json_fields::{DashboardFilter, FilterKind, pairing_is_valid};
use bi_store::models::Dashboard;
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::{folders, locks, trash};
use serde::{Deserialize, Serialize};

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::filters;
use crate::query::unattended::require_placement_filters;
use crate::rbac::content::unprotected_dashboard;
use crate::rbac::locks::{
    delete_lock, filter_change_locked, kept_query, move_locked, require_unlocked,
};
use crate::routes::admin::widgets::project_must_exist;
use crate::routes::build::{BuildUser, require_no_sql};
use crate::routes::filter_values;
use crate::routes::input::{JsonBody, PathParams, not_blank, require};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct DashboardBody {
    id: i64,
    folder_id: i64,
    title: String,
    description: String,
    filters: Vec<FilterBody>,
}

impl DashboardBody {
    /// `reads_sql` says of a database whether the answer carries the SQL of
    /// the values queries on it (`rbac::reads_sql`).
    pub fn new(dashboard: Dashboard, reads_sql: impl Fn(i64) -> bool) -> Self {
        Self {
            id: dashboard.id,
            folder_id: dashboard.folder_id,
            title: dashboard.title,
            description: dashboard.description,
            filters: dashboard
                .filters
                .into_iter()
                .map(|filter| FilterBody::new(filter, &reads_sql))
                .collect(),
        }
    }
}

/// A filter as the routes answer it. `values_query` is always present, `null`
/// for a filter without one, though the stored form leaves the key out.
#[derive(Debug, Serialize)]
pub(crate) struct FilterBody {
    name: String,
    label: String,
    kind: FilterKind,
    multiple: bool,
    allowed_values: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    default_values: Vec<String>,
    values_query: Option<ValuesQueryBody>,
    #[serde(skip_serializing_if = "Option::is_none")]
    range_to: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    depends_on: Option<String>,
}

impl FilterBody {
    pub(crate) fn new(filter: DashboardFilter, reads_sql: impl Fn(i64) -> bool) -> Self {
        Self {
            name: filter.name,
            label: filter.label,
            kind: filter.kind,
            multiple: filter.multiple,
            allowed_values: filter.allowed_values,
            default_values: filter.default_values,
            range_to: filter.range_to,
            depends_on: filter.depends_on,
            values_query: filter.values_query.map(|query| ValuesQueryBody {
                project_id: query.project_id,
                sql: reads_sql(query.project_id).then_some(query.sql),
            }),
        }
    }
}

/// The viewer needs to know a list exists, not how it is made: the field
/// is left out, not `null`, like a widget's `sql_query`.
#[derive(Debug, Serialize)]
struct ValuesQueryBody {
    project_id: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    sql: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewDashboard {
    folder_id: i64,
    title: String,
    description: String,
    filters: Vec<DashboardFilter>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DashboardUpdate {
    folder_id: i64,
    title: String,
    description: String,
    filters: Vec<DashboardFilter>,
}

pub async fn create(
    browser: BrowserAccess,
    builder: BuildUser,
    State(state): State<AppState>,
    JsonBody(mut body): JsonBody<NewDashboard>,
) -> Result<Response, AppError> {
    builder.require_folder(body.folder_id)?;
    keep_values_queries(&builder, &mut body.filters, &[])?;
    let input = validate(body.title, body.description, body.filters)?;
    check_sources(&state, &browser, &builder, &input.filters).await?;
    let dashboard =
        dashboards::create_at(&state.pool, body.folder_id, &input, builder.revision()).await?;
    answer(&state, browser, &builder, dashboard.id, StatusCode::CREATED).await
}

pub async fn update(
    browser: BrowserAccess,
    builder: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(mut body): JsonBody<DashboardUpdate>,
) -> Result<Response, AppError> {
    let saved = builder.dashboard(&state.pool, id).await?;
    builder.require_folder(body.folder_id)?;
    let set = builder.require_editable(&state.pool, id).await?;
    let linked = body.filters.iter().any(|f| f.depends_on.is_some());
    if linked {
        // Ordinary edit locks exempt admins. A pinned consumer cannot prove
        // membership in a linked list, regardless of who edits the board.
        let pinned = if builder.is_admin() {
            locks::of_dashboard(&state.pool, id).await?.has_pins()
        } else {
            set.has_pins()
        };
        require_unlocked(pinned)?;
        if !unprotected_dashboard(&state.pool, id).await? {
            return Err(AppError::Forbidden);
        }
    }
    let (role, perms) = (builder.user.role, builder.perms());
    require_unlocked(body.folder_id != saved.folder_id && move_locked(role, perms, &set))?;
    let written = builder.foreign_sql(&state.pool, id, &set).await?;
    require_unlocked(filter_change_locked(
        role,
        perms,
        &set,
        &saved.filters,
        &body.filters,
        &written,
    ))?;
    keep_values_queries(&builder, &mut body.filters, &saved.filters)?;
    require_link_sql(&builder, &saved.filters)?;
    let input = validate(body.title, body.description, body.filters)?;
    folder_must_exist(&state, body.folder_id).await?;
    check_sources(&state, &browser, &builder, &input.filters).await?;
    require_placement_filters(&state.pool, &saved, &input.filters).await?;
    // An ordinary edit can replace either query while the catalog is loading
    // without advancing the access revision on an unprotected installation.
    if linked && dashboards::get(&state.pool, id).await? != saved {
        return Err(AppError::Conflict);
    }
    dashboards::update_at(&state.pool, id, body.folder_id, &input, builder.revision()).await?;
    state.cache.forget_dashboard(id);
    answer(&state, browser, &builder, id, StatusCode::OK).await
}

/// Run on the old definition before unlinking and the effective definition
/// after restoring redacted queries. Neither end can borrow hidden SQL.
fn require_link_sql(builder: &BuildUser, filters: &[DashboardFilter]) -> Result<(), AppError> {
    if let Some(child) = filters.iter().find(|f| f.depends_on.is_some()) {
        let ends = filters
            .iter()
            .filter(|f| f.name == child.name || Some(&f.name) == child.depends_on.as_ref());
        for query in ends.filter_map(|f| f.values_query.as_ref()) {
            require_no_sql(!builder.writes_sql(query.project_id))?;
        }
    }
    Ok(())
}

async fn check_sources(
    state: &AppState,
    browser: &BrowserAccess,
    builder: &BuildUser,
    filters: &[DashboardFilter],
) -> Result<(), AppError> {
    if browser.user != builder.user {
        return Err(AppError::Forbidden);
    }
    if filters.iter().any(|f| f.depends_on.is_some()) {
        require_link_sql(builder, filters)?;
        let protected = &builder.perms().field_sources;
        if filters
            .iter()
            .filter_map(|f| f.values_query.as_ref())
            .any(|query| protected.contains_key(&query.project_id))
        {
            return Err(AppError::Forbidden);
        }
    }
    values_queries_name_known_projects(state, filters).await?;
    browser.recheck(&state.pool).await?;
    let checked = filter_values::validate(state, filters).await;
    browser.recheck(&state.pool).await?;
    checked
}

async fn answer(
    state: &AppState,
    browser: BrowserAccess,
    writer: &BuildUser,
    id: i64,
    status: StatusCode,
) -> Result<Response, AppError> {
    // A successful write may itself advance the revision. Authorize the
    // fresh read and never expand SQL visibility beyond the original grant.
    let pool = &state.pool;
    let access = browser.after_write(pool).await?;
    let reader = {
        let mut conn = pool.acquire().await.map_err(StoreError::from)?;
        BuildUser::load(&mut conn, access.user.clone()).await?
    };
    let dashboard = reader.dashboard(pool, id).await?;
    writer.require_folder(dashboard.folder_id)?;
    let body = DashboardBody::new(dashboard, |id| {
        writer.reads_sql(Some(id)) && reader.reads_sql(Some(id))
    });
    access
        .deliver(pool, (status, Json(body)).into_response())
        .await
}

/// Moves it to the trash (`routes::admin::trash`), with all that is on it.
pub async fn delete(
    builder: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    builder.dashboard(&state.pool, id).await?;
    let set = builder.locks(&state.pool, id).await?;
    require_unlocked(delete_lock(builder.user.role, &set).is_some())?;
    trash::trash_dashboard_at(&state.pool, id, builder.revision()).await?;
    state.cache.forget_dashboard(id);
    Ok(StatusCode::NO_CONTENT)
}

/// A values query is SQL, written only for a database the user uses. A filter
/// sent without one keeps the saved query of a database they do not use, which
/// is not theirs to remove. An admin uses every database, so theirs go through
/// as sent.
pub(super) fn keep_values_queries(
    builder: &BuildUser,
    filters: &mut [DashboardFilter],
    saved: &[DashboardFilter],
) -> Result<(), AppError> {
    for query in filters.iter().filter_map(|f| f.values_query.as_ref()) {
        let id = query.project_id;
        if builder.perms().field_sources.contains_key(&id) && !builder.uses(id) {
            return Err(AppError::Forbidden);
        }
        require_no_sql(!builder.writes_sql(id))?;
    }
    for filter in filters {
        let before = saved.iter().find(|kept| kept.name == filter.name);
        let before = before.and_then(|kept| kept.values_query.as_ref());
        filter.values_query = kept_query(filter.values_query.as_ref(), before, |id| {
            builder.writes_sql(id)
        })
        .cloned();
    }
    Ok(())
}

pub(super) fn validate(
    title: String,
    description: String,
    filters: Vec<DashboardFilter>,
) -> Result<DashboardInput, AppError> {
    require(not_blank(&title) && filters_fit(&filters))?;
    Ok(DashboardInput {
        title,
        description,
        filters,
    })
}

/// What a dashboard's filters and a question's must be.
pub(super) fn filters_fit(filters: &[DashboardFilter]) -> bool {
    filters::names_are_valid(filters)
        && filters::values_queries_are_valid(filters)
        && pairing_is_valid(filters)
        && filters
            .iter()
            .all(|f| f.accepts_defaults(&f.default_values))
}

/// A folder that does not exist is a bad value in the body, not a missing
/// entity: the store alone would answer `not_found`, like a missing dashboard.
pub(super) async fn folder_must_exist(state: &AppState, folder_id: i64) -> Result<(), AppError> {
    match folders::get(&state.pool, folder_id).await {
        Ok(_) => Ok(()),
        Err(StoreError::NotFound) => Err(AppError::InvalidInput),
        Err(other) => Err(other.into()),
    }
}

pub(super) async fn values_queries_name_known_projects(
    state: &AppState,
    filters: &[DashboardFilter],
) -> Result<(), AppError> {
    let queries = filters
        .iter()
        .filter_map(|filter| filter.values_query.as_ref());
    for query in queries {
        project_must_exist(state, query.project_id).await?;
    }
    Ok(())
}

#[cfg(test)]
mod linked_tests;
#[cfg(test)]
mod move_tests;
#[cfg(test)]
mod range_to_tests;
#[cfg(test)]
mod values_query_tests;

#[cfg(test)]
mod tests;
