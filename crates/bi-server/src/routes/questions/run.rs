//! A saved question run from its own page: its folder and its database
//! through `rbac`, its own filters, no cache, and a log row of source
//! `question`.

use axum::extract::State;
use axum::response::Response;
use bi_engine::executor::{Format, Query};
use bi_store::StoreError;
use bi_store::models::QuerySource;
use bi_store::repos::{projects, questions};

use super::open;
use crate::auth::CurrentUser;
use crate::error::AppError;
use crate::query::filters;
use crate::query::log::RunContext;
use crate::query::slot::hold;
use crate::query::{self, json_output};
use crate::rbac;
use crate::routes::access::folder_access;
use crate::routes::filter_values::read_list;
use crate::routes::input::{JsonBody, PathParams};
use crate::routes::widgets::RunBody;
use crate::state::AppState;

pub async fn run(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<RunBody>,
) -> Result<Response, AppError> {
    let access = folder_access(&state.pool, user.role, user.id).await?;
    let question = open(&state, &access, id).await?;
    let database = projects::get(&state.pool, question.project_id).await?;
    rbac::run_check(user.role, &access, question.folder_id, Some(&database))?;
    let source = query::runnable_source(&state, &database)?;
    let values = filters::resolve_today(&state, &question.filters, &body.filters)?;
    let vars = filters::variables(&question.filters, &values)?;
    let query = Query {
        sql: &question.sql_query,
        vars: &vars,
        format: Format::Json,
    };
    let run = RunContext {
        user_id: Some(user.id),
        project_id: database.id,
        widget_id: None,
        source: QuerySource::Question,
    };
    let slot = state.slots.take().await?;
    let output = query::run_logged(&state, &source, &query, run).await?;
    Ok(hold(json_output(output), slot))
}

/// The list of values of one of the question's filters, as a dashboard's is
/// read, and never cached.
pub async fn values(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams((id, name)): PathParams<(i64, String)>,
) -> Result<Response, AppError> {
    let access = folder_access(&state.pool, user.role, user.id).await?;
    // Before the filter is looked up, so someone who may not open the question
    // learns nothing about which filters it has.
    let question = questions::get(&state.pool, id).await?;
    rbac::run_check(user.role, &access, question.folder_id, None)?;
    let list = question
        .filters
        .into_iter()
        .find(|filter| filter.name == name)
        .and_then(|filter| filter.values_query)
        .ok_or(StoreError::NotFound)?;
    let database = projects::get(&state.pool, list.project_id).await?;
    rbac::run_check(user.role, &access, question.folder_id, Some(&database))?;
    let source = query::values_source(&state, &database)?;
    let run = RunContext {
        user_id: Some(user.id),
        project_id: database.id,
        widget_id: None,
        source: QuerySource::Question,
    };
    let slot = state.slots.take().await?;
    let output = read_list(&state, &source, &list.sql, run).await?;
    Ok(hold(json_output(output), slot))
}
