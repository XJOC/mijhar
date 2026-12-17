//! `GET` and `POST /alerts/:id/leave` and `/schedules/:id/leave`: a recipient
//! stops an alert or a report for themselves. It takes a signed-in session
//! and acts on that user alone, so a link in a forwarded message stops
//! nothing for anyone else. Whoever is not a recipient gets `404`, as does an
//! alert or report that does not exist.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use bi_store::repos::{alerts, reports};
use serde::Serialize;

use crate::auth::{BrowserAccess, CurrentUser};
use crate::error::AppError;
use crate::rbac::content::unprotected_dashboard;
use crate::routes::input::PathParams;
use crate::state::AppState;

#[derive(Debug, Serialize)]
struct Named {
    name: String,
}

pub async fn name(
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    let name = alerts::name_for_recipient(&state.pool, id, access.user.id).await?;
    let board = alerts::get(&state.pool, id)
        .await
        .map(|item| item.dashboard_id);
    visible_name(&state, access, board.ok(), name).await
}

pub async fn leave(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    alerts::leave(&state.pool, id, user.id).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn schedule_name(
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    let name = reports::name_for_recipient(&state.pool, id, access.user.id).await?;
    let board = reports::get(&state.pool, id)
        .await
        .map(|item| item.dashboard_id);
    visible_name(&state, access, board.ok(), name).await
}

pub async fn schedule_leave(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    reports::leave(&state.pool, id, user.id).await?;
    Ok(StatusCode::NO_CONTENT)
}

// A failed dependency lookup must not prevent a recipient from opting out.
async fn visible_name(
    state: &AppState,
    access: BrowserAccess,
    board: Option<i64>,
    mut name: String,
) -> Result<Response, AppError> {
    let visible = if let Some(id) = board {
        unprotected_dashboard(&state.pool, id)
            .await
            .unwrap_or(false)
    } else {
        false
    };
    if !visible {
        name.clear();
    }
    access
        .deliver(&state.pool, Json(Named { name }).into_response())
        .await
}
