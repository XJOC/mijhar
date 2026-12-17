//! Administration of roles and their ordinary grants.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use bi_store::repos::roles::admin::{self, Fields};

use crate::auth::{AdminAccess, BrowserAccess};
use crate::error::AppError;
use crate::routes::input::{JsonBody, PathParams};
use crate::state::AppState;

pub(crate) async fn list(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
) -> Result<Response, AppError> {
    let roles = admin::list(&state.pool).await?;
    access
        .deliver(&state.pool, Json(roles).into_response())
        .await
}

pub(crate) async fn create(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    JsonBody(body): JsonBody<Fields>,
) -> Result<Response, AppError> {
    save(access, state, None, body).await
}

pub(crate) async fn update(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<Fields>,
) -> Result<Response, AppError> {
    save(access, state, Some(id), body).await
}

async fn save(
    access: BrowserAccess,
    state: AppState,
    id: Option<i64>,
    body: Fields,
) -> Result<Response, AppError> {
    let saved = admin::save(&state.pool, id, body, &access.admin_stamp()?).await?;
    let access = if saved.changed_access {
        access.after_write(&state.pool).await?
    } else {
        access
    };
    crate::rbac::require_admin(access.user.role)?;
    let role = saved.read(&state.pool, &access.admin_stamp()?).await?;
    let status = if id.is_some() {
        StatusCode::OK
    } else {
        StatusCode::CREATED
    };
    access
        .deliver(&state.pool, (status, Json(role)).into_response())
        .await
}

pub(crate) async fn delete(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    admin::delete(&state.pool, id, &access.admin_stamp()?).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests;
