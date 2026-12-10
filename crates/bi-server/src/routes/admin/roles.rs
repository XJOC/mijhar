//! `/admin/roles`: the roles people hold, which hold every permission. The
//! rules of a role, the admin role's among them, and the one transaction of a
//! save are `bi-store`'s.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::repos::roles::{self, RoleDatabase, RoleFolder, RoleGrants, RoleInput, WrittenRole};
use serde::{Deserialize, Serialize};

use crate::auth::AdminUser;
use crate::error::AppError;
use crate::routes::input::{JsonBody, PathParams};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct RoleBody {
    id: i64,
    name: String,
    /// The one role that may do everything, and is never changed.
    is_admin: bool,
    /// How many users hold it.
    users: i64,
    #[serde(flatten)]
    grants: RoleGrants,
}

impl From<WrittenRole> for RoleBody {
    fn from(role: WrittenRole) -> Self {
        Self {
            id: role.id,
            name: role.name,
            is_admin: role.is_admin,
            users: role.users,
            grants: role.grants,
        }
    }
}

/// The body of both create and update: a save replaces every grant.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RoleFields {
    name: String,
    folders: Vec<RoleFolder>,
    databases: Vec<RoleDatabase>,
}

impl From<RoleFields> for RoleInput {
    fn from(fields: RoleFields) -> Self {
        Self {
            name: fields.name,
            grants: RoleGrants {
                folders: fields.folders,
                databases: fields.databases,
            },
        }
    }
}

pub async fn list(
    _admin: AdminUser,
    State(state): State<AppState>,
) -> Result<Json<Vec<RoleBody>>, AppError> {
    let roles = roles::list(&state.pool).await?;
    Ok(Json(roles.into_iter().map(RoleBody::from).collect()))
}

pub async fn create(
    _admin: AdminUser,
    State(state): State<AppState>,
    JsonBody(body): JsonBody<RoleFields>,
) -> Result<(StatusCode, Json<RoleBody>), AppError> {
    let role = roles::create(&state.pool, &body.into()).await?;
    Ok((StatusCode::CREATED, Json(role.into())))
}

pub async fn update(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<RoleFields>,
) -> Result<Json<RoleBody>, AppError> {
    let role = roles::update(&state.pool, id, &body.into()).await?;
    Ok(Json(role.into()))
}

pub async fn delete(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    roles::delete(&state.pool, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests;
