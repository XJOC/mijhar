//! Favorites and recent views are scoped to the signed-in user.

pub(crate) mod password;
mod selected;

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use bi_store::models::{Role, User, UserPermissions};
use bi_store::repos::favorites::{self, FavoriteError};
use bi_store::repos::recent_views::{self, Candidate, Kind};
use bi_store::repos::users;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

use crate::auth::BrowserAccess;
use crate::dates::timestamp;
use crate::error::AppError;
use crate::rbac::content::ContentAccess;
use crate::rbac::{self, FolderAccess};
use crate::routes::access::{grants_and_folders, open_dashboard};
use crate::routes::input::PathParams;
use crate::state::AppState;

/// One entry of `GET /me/recent`.
#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum RecentBody {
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
    browser: BrowserAccess,
    State(state): State<AppState>,
    PathParams(dashboard_id): PathParams<i64>,
) -> Result<Response, AppError> {
    let user = &browser.user;
    let (perms, access) = grants_and_folders(&state.pool, user.role, user.id).await?;
    let content = ContentAccess::load(&state.pool, user.role, &perms).await?;
    if !content.dashboard(dashboard_id) {
        return Err(AppError::Forbidden);
    }
    open_dashboard(&state.pool, &access, dashboard_id).await?;
    browser.recheck(&state.pool).await?;
    match favorites::add_visible(&state.pool, user.id, dashboard_id, |id, folder| {
        access.sees(folder) && content.dashboard(id)
    })
    .await
    {
        Ok(()) => {
            browser
                .deliver(&state.pool, StatusCode::NO_CONTENT.into_response())
                .await
        }
        Err(FavoriteError::Full) => Err(AppError::InvalidInput),
        Err(FavoriteError::Store(err)) => Err(err.into()),
    }
}

/// A user can remove their own favorite even after losing the dashboard.
pub async fn remove_favorite(
    browser: BrowserAccess,
    State(state): State<AppState>,
    PathParams(dashboard_id): PathParams<i64>,
) -> Result<Response, AppError> {
    browser.recheck(&state.pool).await?;
    favorites::remove(&state.pool, browser.user.id, dashboard_id).await?;
    browser
        .deliver(&state.pool, StatusCode::NO_CONTENT.into_response())
        .await
}

pub async fn recent(
    browser: BrowserAccess,
    State(state): State<AppState>,
) -> Result<Response, AppError> {
    let user = &browser.user;
    let mut access = RecentAccess::load(&state, user).await?;
    access.verify_history(&state, &browser).await?;
    let rows = recent_views::list_visible(&state.pool, user.id, |row| access.allows(row)).await?;
    let items: Vec<_> = rows.into_iter().filter_map(body).collect();
    browser
        .deliver(&state.pool, Json(items).into_response())
        .await
}

struct RecentAccess {
    role: Role,
    perms: UserPermissions,
    folders: FolderAccess,
    content: ContentAccess,
    selected: BTreeMap<i64, BTreeSet<String>>,
}

impl RecentAccess {
    async fn load(state: &AppState, user: &User) -> Result<Self, AppError> {
        let (perms, folders) = grants_and_folders(&state.pool, user.role, user.id).await?;
        let content = ContentAccess::load(&state.pool, user.role, &perms).await?;
        Ok(Self {
            role: user.role,
            perms,
            folders,
            content,
            selected: BTreeMap::new(),
        })
    }

    fn permitted_id(&self, kind: Kind, target: &str) -> Option<i64> {
        match kind {
            Kind::Dashboard => target.parse().ok().filter(|&id| self.content.dashboard(id)),
            Kind::Table => {
                let (id, table) = table_target(target)?;
                (rbac::uses_database(self.role, &self.perms, id)
                    || self
                        .selected
                        .get(&id)
                        .is_some_and(|names| names.contains(table)))
                .then_some(id)
            }
        }
    }

    fn allows(&self, row: &Candidate) -> bool {
        let Some(id) = self.permitted_id(row.view.kind, &row.view.target) else {
            return false;
        };
        match row.view.kind {
            Kind::Dashboard => {
                row.dashboard_id == Some(id)
                    && row
                        .folder_id
                        .is_some_and(|folder| self.folders.sees(folder))
            }
            Kind::Table => row.project_id == Some(id),
        }
    }
}

fn body(row: Candidate) -> Option<RecentBody> {
    let viewed_at = timestamp(row.view.viewed_at);
    Some(match row.view.kind {
        Kind::Dashboard => RecentBody::Dashboard {
            id: row.dashboard_id?,
            title: row.title?,
            folder_id: row.folder_id?,
            viewed_at,
        },
        Kind::Table => {
            let (project_id, table) = table_target(&row.view.target)?;
            RecentBody::Table {
                project_id,
                table: table.to_owned(),
                viewed_at,
            }
        }
    })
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
    let result = async {
        let revision = crate::query::cache::generation(&state.pool).await?;
        record_open(state, user_id, kind, target, revision).await
    }
    .await;
    if result.is_err() {
        tracing::warn!(user_id, "recent view not noted");
    }
}

pub(super) async fn record_open(
    state: &AppState,
    user_id: i64,
    kind: Kind,
    target: &str,
    revision: i64,
) -> Result<(), AppError> {
    let user = users::get(&state.pool, user_id).await?;
    if !user.is_active {
        return Ok(());
    }
    let mut access = RecentAccess::load(state, &user).await?;
    let mut tx = state
        .pool
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(bi_store::StoreError::from)?;
    let current: Option<i64> = sqlx::query_scalar(
        "SELECT f.revision FROM field_state f JOIN user_accounts u ON u.id = ?
         WHERE f.id = 1 AND u.is_active = 1 AND u.role_id = ?",
    )
    .bind(user_id)
    .bind(user.role_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(bi_store::StoreError::from)?;
    if current != Some(revision)
        || bi_store::repos::permissions::for_user_in(&mut tx, user_id).await? != access.perms
    {
        return Ok(());
    }
    access.local_history(&mut tx, user_id, kind, target).await?;
    if access.permitted_id(kind, target).is_none() {
        return Ok(());
    }
    recent_views::record_visible_in(tx, user_id, kind, target, |row| access.allows(row)).await?;
    Ok(())
}

#[cfg(test)]
mod field_tests;
#[cfg(test)]
mod selected_tests;
#[cfg(test)]
mod tests;
