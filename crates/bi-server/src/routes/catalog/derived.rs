//! Saved, author-only questions over one approved builder stage.

mod access;
#[cfg(test)]
mod access_tests;
#[cfg(test)]
#[cfg(feature = "live-db")]
mod live_tests;
mod step;
#[cfg(test)]
mod tests;

use axum::Json;
use axum::body::to_bytes;
use axum::extract::{Request, State};
use axum::http::Uri;
use axum::response::{IntoResponse, Response};
use bi_engine::executor::{self, Format, Query};
use bi_engine::source::Sources;
use bi_store::models::QuerySource;
use bi_store::repos::catalog;

use self::access::{Approval, conceal};
use super::{ModelQuery, NewDerived};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::log::RunContext;
use crate::query::slot::hold;
use crate::query::{self, json_output};
use crate::routes::input::{JsonBody, PathParams, QueryParams, require};
use crate::routes::widgets::checked_slot;
use crate::state::AppState;

pub(crate) async fn list(
    browser: BrowserAccess,
    State(state): State<AppState>,
    QueryParams(params): QueryParams<ModelQuery>,
) -> Result<Response, AppError> {
    let approved = Approval::load(&state, browser, params.model_id, params.folder_id, None).await?;
    approved.source.available(&approved.model)?;
    let mut questions = catalog::derived_for_model(&state.pool, params.model_id).await?;
    // An interrupted step still belongs in its author's list. Losing its
    // column must not hide other steps or grant access to another folder.
    questions.retain(|q| q.folder_id == params.folder_id);
    approved
        .deliver(&state.pool, Json(questions).into_response())
        .await
}

pub(crate) async fn save(
    browser: BrowserAccess,
    State(state): State<AppState>,
    uri: Uri,
    JsonBody(draft): JsonBody<NewDerived>,
) -> Result<Response, AppError> {
    require(uri.query().is_none())?;
    let approved = Approval::load(
        &state,
        browser,
        draft.model_id,
        draft.folder_id,
        Some(draft.revision),
    )
    .await?;
    let sql = step::sql(&approved.source, &approved.model, &draft.step)?;
    bi_engine::guard::check(&sql, &approved.source.project.db_name)?;
    let (current, saved) = approved.insert(&state, &draft).await?;
    current
        .deliver(&state.pool, Json(saved).into_response())
        .await
}

pub(crate) async fn run(
    browser: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    request: Request,
) -> Result<Response, AppError> {
    require(request.uri().query().is_none())?;
    require(to_bytes(request.into_body(), 0).await.is_ok())?;
    let slot = checked_slot(&state, &browser).await.map_err(conceal)?;
    let question = catalog::derived(&state.pool, id).await?;
    let user_id = browser.user.id;
    let approved =
        Approval::load(&state, browser, question.model_id, question.folder_id, None).await?;
    let sql = step::sql(&approved.source, &approved.model, &question.step)
        .map_err(|_| AppError::Conflict)?;
    let mut source = query::runnable_source(&state, &approved.source.project)?;
    // A single COUNT or SUM, including the JSON envelope.
    source.limits.max_rows = source.limits.max_rows.min(1);
    source.limits.max_bytes = source.limits.max_bytes.min(1024);
    let query = Query {
        sql: &sql,
        vars: &[],
        format: Format::Json,
    };
    let context = RunContext {
        user_id: Some(user_id),
        project_id: source.id,
        widget_id: None,
        source: QuerySource::Question,
    };
    approved.check(&state.pool).await?;
    // A shared pool keyed only by project id could still point at the
    // connection preceding the one checked against the live schema.
    let execution = executor::execute_checked(
        &Sources::new(),
        &state.limiter,
        &source,
        &query,
        approved.check(&state.pool),
    )
    .await?;
    let output = query::logged(&state, context, execution).await;
    approved.check(&state.pool).await?;
    let output = output?;
    let current = approved.confirm(&state, &question).await?;
    current
        .deliver(&state.pool, hold(json_output(output), slot))
        .await
}
