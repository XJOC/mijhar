//! `/admin/dashboards`. The list is the workspace tree and the full read is
//! `GET /dashboards/:id`, so only writes live here. Saving a dashboard with
//! another `folder_id` moves it, even to a folder of another project. A
//! builder does all of it in the folders they build in (`routes::build`).

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::StoreError;
use bi_store::json_fields::{DashboardFilter, FilterKind, pairing_is_valid};
use bi_store::models::Dashboard;
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::{folders, trash};
use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::query::filters;
use crate::rbac::locks::{
    delete_lock, filter_change_locked, kept_query, move_locked, require_unlocked,
};
use crate::routes::admin::widgets::project_must_exist;
use crate::routes::build::{BuildUser, require_no_sql};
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
    builder: BuildUser,
    State(state): State<AppState>,
    JsonBody(mut body): JsonBody<NewDashboard>,
) -> Result<(StatusCode, Json<DashboardBody>), AppError> {
    builder.require_folder(body.folder_id)?;
    keep_values_queries(&builder, &mut body.filters, &[])?;
    let input = validate(body.title, body.description, body.filters)?;
    values_queries_name_known_projects(&state, &input.filters).await?;
    let dashboard =
        dashboards::create_at(&state.pool, body.folder_id, &input, builder.revision()).await?;
    let answer = DashboardBody::new(dashboard, |id| builder.reads_sql(Some(id)));
    Ok((StatusCode::CREATED, Json(answer)))
}

pub async fn update(
    builder: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(mut body): JsonBody<DashboardUpdate>,
) -> Result<Json<DashboardBody>, AppError> {
    let saved = builder.dashboard(&state.pool, id).await?;
    builder.require_folder(body.folder_id)?;
    let set = builder.require_editable(&state.pool, id).await?;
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
    let input = validate(body.title, body.description, body.filters)?;
    values_queries_name_known_projects(&state, &input.filters).await?;
    folder_must_exist(&state, body.folder_id).await?;
    let dashboard =
        dashboards::update_at(&state.pool, id, body.folder_id, &input, builder.revision()).await?;
    state.cache.forget_dashboard(id);
    Ok(Json(DashboardBody::new(dashboard, |id| {
        builder.reads_sql(Some(id))
    })))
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
mod move_tests;
#[cfg(test)]
mod range_to_tests;
#[cfg(test)]
mod values_query_tests;

#[cfg(test)]
mod tests;
