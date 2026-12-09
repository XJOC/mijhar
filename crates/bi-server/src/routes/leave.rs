//! `GET` and `POST /alerts/:id/leave` and `/schedules/:id/leave`: a recipient
//! stops an alert or a report for themselves. It takes a signed-in session
//! and acts on that user alone, so a link in a forwarded message stops
//! nothing for anyone else. Whoever is not a recipient gets `404`, as does an
//! alert or report that does not exist.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::repos::{alerts, reports};
use serde::Serialize;

use crate::auth::CurrentUser;
use crate::error::AppError;
use crate::routes::input::PathParams;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct Named {
    name: String,
}

pub async fn name(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Json<Named>, AppError> {
    let name = alerts::name_for_recipient(&state.pool, id, user.id).await?;
    Ok(Json(Named { name }))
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
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Json<Named>, AppError> {
    let name = reports::name_for_recipient(&state.pool, id, user.id).await?;
    Ok(Json(Named { name }))
}

pub async fn schedule_leave(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    reports::leave(&state.pool, id, user.id).await?;
    Ok(StatusCode::NO_CONTENT)
}
