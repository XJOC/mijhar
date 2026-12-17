//! `/admin/trash` (plan 2.37): the dashboards and saved questions that were
//! deleted, and bringing one back or deleting it for good. Moving one here is
//! its `DELETE` route's. Whoever builds in an item's folder may, a dashboard
//! under its delete lock.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::repos::trash::{self as stored, Entry, Kind};
use serde::Serialize;

use crate::auth::BrowserAccess;
use crate::dates::timestamp;
use crate::error::AppError;
use crate::rbac::content::ContentAccess;
use crate::rbac::locks::{Lock, delete_lock, require_unlocked};
use crate::routes::build::BuildUser;
use crate::routes::input::PathParams;
use crate::state::AppState;

/// Entries one answer holds, the last trashed first.
const SHOWN: usize = 500;

#[derive(Debug, Serialize)]
pub struct TrashBody {
    items: Vec<ItemBody>,
    /// There are more than `SHOWN`.
    truncated: bool,
}

#[derive(Debug, Serialize)]
struct ItemBody {
    kind: Kind,
    id: i64,
    folder_id: i64,
    title: String,
    trashed_at: String,
    /// Why this user may not restore it or delete it for good.
    delete_lock: Option<Lock>,
}

impl ItemBody {
    fn new(entry: Entry, user: &BuildUser) -> Self {
        Self {
            delete_lock: delete_lock(user.user.role, &entry.locks),
            kind: entry.kind,
            id: entry.id,
            folder_id: entry.folder_id,
            title: entry.title,
            trashed_at: timestamp(entry.trashed_at),
        }
    }
}

fn visible(access: &ContentAccess, kind: Kind, id: i64) -> bool {
    match kind {
        Kind::Dashboard => access.dashboard(id),
        Kind::Question => access.question(id),
    }
}

pub async fn list(
    browser: BrowserAccess,
    user: BuildUser,
    State(state): State<AppState>,
) -> Result<Json<TrashBody>, AppError> {
    // One more than is shown says whether there are more.
    let limit = i64::try_from(SHOWN + 1).unwrap_or(i64::MAX);
    let access = ContentAccess::load(&state.pool, user.user.role, user.perms()).await?;
    let mut entries =
        stored::list_visible(&state.pool, &user.built_folders(), limit, |kind, id| {
            visible(&access, kind, id)
        })
        .await?;
    browser.recheck(&state.pool).await?;
    let truncated = entries.len() > SHOWN;
    entries.truncate(SHOWN);
    let items = entries
        .into_iter()
        .map(|entry| ItemBody::new(entry, &user))
        .collect();
    Ok(Json(TrashBody { items, truncated }))
}

pub async fn restore(
    browser: BrowserAccess,
    user: BuildUser,
    State(state): State<AppState>,
    PathParams((kind, id)): PathParams<(Kind, i64)>,
) -> Result<StatusCode, AppError> {
    let revision = require_manageable(&user, &state, kind, id).await?;
    browser.recheck(&state.pool).await?;
    stored::restore_at(&state.pool, kind, id, revision).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn purge(
    browser: BrowserAccess,
    user: BuildUser,
    State(state): State<AppState>,
    PathParams((kind, id)): PathParams<(Kind, i64)>,
) -> Result<StatusCode, AppError> {
    let revision = require_manageable(&user, &state, kind, id).await?;
    browser.recheck(&state.pool).await?;
    stored::purge_at(&state.pool, kind, id, revision).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Restoring and deleting for good take the same: the item is in the trash,
/// the user builds in its folder, and a dashboard's delete lock lets them.
async fn require_manageable(
    user: &BuildUser,
    state: &AppState,
    kind: Kind,
    id: i64,
) -> Result<i64, AppError> {
    let revision = stored::access_revision(&state.pool).await?;
    user.require_folder(stored::folder_of(&state.pool, kind, id).await?)?;
    let access = ContentAccess::load(&state.pool, user.user.role, user.perms()).await?;
    if !visible(&access, kind, id) {
        return Err(AppError::Forbidden);
    }
    if kind == Kind::Question
        && !stored::placements_allowed(&state.pool, id, |board| access.dashboard(board)).await?
    {
        return Err(AppError::Forbidden);
    }
    if kind == Kind::Dashboard {
        let set = user.locks(&state.pool, id).await?;
        require_unlocked(delete_lock(user.user.role, &set).is_some())?;
    }
    Ok(revision)
}

#[cfg(test)]
mod tests;
