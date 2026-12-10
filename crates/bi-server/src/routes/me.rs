//! `/me/*`: the signed-in user's own favorites and recent views. Nothing here
//! reaches another user's rows, so the only check is whether the user may
//! still open what a row names.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::StoreError;
use bi_store::models::{User, UserPermissions};
use bi_store::repos::favorites::{self, FavoriteError};
use bi_store::repos::folders;
use bi_store::repos::recent_views::{self, Kind, RecentView};
use bi_store::repos::{permissions, projects};
use serde::Serialize;

use crate::auth::CurrentUser;
use crate::dates::timestamp;
use crate::error::AppError;
use crate::rbac::{self, FolderAccess};
use crate::routes::access::{folder_access, open_dashboard};
use crate::routes::input::PathParams;
use crate::state::AppState;

/// One entry of `GET /me/recent`.
#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum RecentBody {
    Dashboard {
        id: i64,
        title: String,
        folder_id: i64,
        viewed_at: String,
    },
    Table {
        project_id: i64,
        table: String,
        viewed_at: String,
    },
}

/// A dashboard the user may not open is `403`, a missing one `404`, and
/// the 51st favorite `422`: the limit is a bad request, not a state clash.
pub async fn add_favorite(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams(dashboard_id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    let access = folder_access(&state.pool, user.role, user.id).await?;
    open_dashboard(&state.pool, &access, dashboard_id).await?;
    match favorites::add(&state.pool, user.id, dashboard_id).await {
        Ok(()) => Ok(StatusCode::NO_CONTENT),
        Err(FavoriteError::Full) => Err(AppError::InvalidInput),
        Err(FavoriteError::Store(err)) => Err(err.into()),
    }
}

/// Needs no access check: it only removes the user's own row.
pub async fn remove_favorite(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams(dashboard_id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    favorites::remove(&state.pool, user.id, dashboard_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn recent(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
) -> Result<Json<Vec<RecentBody>>, AppError> {
    let perms = permissions::for_user(&state.pool, user.id).await?;
    // One tree for every entry, not one per dashboard.
    let tree = folders::tree(&state.pool).await?;
    let access = FolderAccess::new(user.role, &perms, &tree);
    let mut shown = Vec::new();
    for view in recent_views::list(&state.pool, user.id).await? {
        if let Some(body) = still_open(&state, &user, (&perms, &access), view).await? {
            shown.push(body);
        }
    }
    Ok(Json(shown))
}

/// The entry, or `None` when its target is gone or the user lost it.
async fn still_open(
    state: &AppState,
    user: &User,
    (perms, access): (&UserPermissions, &FolderAccess),
    view: RecentView,
) -> Result<Option<RecentBody>, AppError> {
    let viewed_at = timestamp(view.viewed_at);
    match view.kind {
        Kind::Dashboard => {
            let Ok(id) = view.target.parse::<i64>() else {
                return Ok(None);
            };
            match open_dashboard(&state.pool, access, id).await {
                Ok(dashboard) => Ok(Some(RecentBody::Dashboard {
                    id,
                    title: dashboard.title,
                    folder_id: dashboard.folder_id,
                    viewed_at,
                })),
                Err(AppError::Forbidden | AppError::Store(StoreError::NotFound)) => Ok(None),
                Err(other) => Err(other),
            }
        }
        Kind::Table => {
            let Some((project_id, table)) = table_target(&view.target) else {
                return Ok(None);
            };
            let project = match projects::get(&state.pool, project_id).await {
                Ok(project) => project,
                Err(StoreError::NotFound) => return Ok(None),
                Err(other) => return Err(other.into()),
            };
            if !rbac::uses_database(user.role, perms, project.id) {
                return Ok(None);
            }
            Ok(Some(RecentBody::Table {
                project_id,
                table: table.to_owned(),
                viewed_at,
            }))
        }
    }
}

/// The target of a table view: `<project_id>/<table>`.
fn table_target(project_id_and_table: &str) -> Option<(i64, &str)> {
    let (project_id, table) = project_id_and_table.split_once('/')?;
    Some((project_id.parse().ok()?, table)).filter(|(_, table)| !table.is_empty())
}

/// Notes that the user opened a dashboard or the first page of a table. A
/// note that fails is logged and nothing more: what was asked for still
/// answers.
pub async fn note_view(state: &AppState, user_id: i64, kind: Kind, target: &str) {
    if let Err(error) = recent_views::record(&state.pool, user_id, kind, target).await {
        tracing::warn!(user_id, %error, "recent view not noted");
    }
}

#[cfg(test)]
mod tests;
