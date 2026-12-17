//! A saved question run from its own page: its folder and its database
//! through `rbac`, its own filters, no cache, and a log row of source
//! `question`.

use axum::extract::State;
use axum::response::Response;
use bi_engine::executor::{Format, Query};
use bi_store::StoreError;
use bi_store::models::{QuerySource, Question, User};
use bi_store::repos::projects;

use super::open;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::filters;
use crate::query::log::RunContext;
use crate::query::slot::hold;
use crate::query::{self, json_output};
use crate::rbac::content::ContentAccess;
use crate::rbac::{self, FolderAccess};
use crate::routes::access::grants_and_folders;
use crate::routes::filter_values::read_list;
use crate::routes::input::{JsonBody, PathParams};
use crate::routes::widgets::RunBody;
use crate::state::AppState;

pub async fn run(
    browser: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<RunBody>,
) -> Result<Response, AppError> {
    let user = &browser.user;
    let (question, access) = open_for_run(&state, user, id).await?;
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
    browser.recheck(&state.pool).await?;
    let output = query::run_logged(&state, &source, &query, run).await?;
    browser
        .deliver(&state.pool, hold(json_output(output), slot))
        .await
}

/// The list of values of one of the question's filters, as a dashboard's is
/// read, and never cached.
pub async fn values(
    browser: BrowserAccess,
    State(state): State<AppState>,
    PathParams((id, name)): PathParams<(i64, String)>,
) -> Result<Response, AppError> {
    let user = &browser.user;
    let (question, access) = open_for_run(&state, user, id).await?;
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
    browser.recheck(&state.pool).await?;
    let output = read_list(&state, &source, &list.sql, run).await?;
    browser
        .deliver(&state.pool, hold(json_output(output), slot))
        .await
}

// Preserve 404 for a card's private question, and authorize the whole saved
// question before looking up even the name of a filter.
async fn open_for_run(
    state: &AppState,
    user: &User,
    id: i64,
) -> Result<(Question, FolderAccess), AppError> {
    let (perms, access) = grants_and_folders(&state.pool, user.role, user.id).await?;
    let question = open(state, &access, id).await?;
    if !ContentAccess::load(&state.pool, user.role, &perms)
        .await?
        .question(id)
    {
        return Err(AppError::Forbidden);
    }
    Ok((question, access))
}
