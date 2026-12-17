//! Explorer-only permissions. A selection never enters the authoring snapshot.

mod projects;

use bi_store::StoreError;
use bi_store::models::{Project, User};
use bi_store::repos::permissions::selection::{Selection, selected_in};
use bi_store::repos::{permissions, projects as project_repo};
use sqlx::{SqliteConnection, SqlitePool};

use super::{is_admin, source_blocked, uses_database};
use crate::error::AppError;

pub(crate) use projects::selected_projects;

pub(crate) enum BrowseScope {
    Full,
    Selected(Selection),
}

// The caller's session may predate a reassignment, including to another viewer role.
async fn check_account(conn: &mut SqliteConnection, user: &User) -> Result<(), AppError> {
    let current =
        sqlx::query_as::<_, User>("SELECT * FROM user_accounts WHERE id = ? AND is_active = 1")
            .bind(user.id)
            .fetch_optional(conn)
            .await
            .map_err(StoreError::from)?;
    if current.as_ref() != Some(user) {
        return Err(AppError::Forbidden);
    }
    Ok(())
}

/// The caller holds a read transaction for the entire decision.
#[cfg(test)]
pub(crate) async fn resolve(
    conn: &mut SqliteConnection,
    user: &User,
    project_id: i64,
) -> Result<BrowseScope, AppError> {
    Ok(read(conn, user, project_id).await?.1)
}

pub(crate) async fn load(
    pool: &SqlitePool,
    user: &User,
    project_id: i64,
) -> Result<(Project, BrowseScope), AppError> {
    let mut tx = pool.begin().await.map_err(StoreError::from)?;
    let result = read(&mut tx, user, project_id).await?;
    tx.commit().await.map_err(StoreError::from)?;
    Ok(result)
}

async fn read(
    conn: &mut SqliteConnection,
    user: &User,
    project_id: i64,
) -> Result<(Project, BrowseScope), AppError> {
    check_account(conn, user).await?;
    let project = match project_repo::get(&mut *conn, project_id).await {
        Err(StoreError::NotFound) if !is_admin(user.role) => return Err(AppError::Forbidden),
        found => found?,
    };
    let perms = permissions::for_user_in(conn, user.id).await?;
    if source_blocked(&perms, project_id) {
        return Err(AppError::Forbidden);
    }
    if !project.is_active {
        return Err(if is_admin(user.role) {
            AppError::ProjectInactive
        } else {
            AppError::Forbidden
        });
    }
    if uses_database(user.role, &perms, project_id) {
        return Ok((project, BrowseScope::Full));
    }
    if project.kind != "mysql" {
        return Err(AppError::Forbidden);
    }
    match selected_in(conn, user.id, project_id).await {
        Ok(Some(selection))
            if selection.project_id == project_id && selection.source_revision > 0 =>
        {
            Ok((project, BrowseScope::Selected(selection)))
        }
        Ok(_) | Err(StoreError::InvalidInput) => Err(AppError::Forbidden),
        Err(error) => Err(error.into()),
    }
}

#[cfg(test)]
#[path = "browse_tests.rs"]
mod tests;
