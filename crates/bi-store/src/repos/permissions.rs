//! A user's grants: folders, which hold for everything under them, and
//! databases, which allow browsing their tables. What they open is decided by
//! the caller (`rbac.rs` in `bi-server`).

use sqlx::SqlitePool;

use crate::error::StoreError;
use crate::models::{DatabasePermission, FolderPermission, UserPermissions};

/// A second grant of the same folder is a `Conflict`; a missing user or
/// folder is `NotFound`.
pub async fn grant_folder(
    pool: &SqlitePool,
    user_id: i64,
    folder_id: i64,
) -> Result<(), StoreError> {
    sqlx::query("INSERT INTO folder_permissions (user_id, folder_id) VALUES (?, ?)")
        .bind(user_id)
        .bind(folder_id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn revoke_folder(
    pool: &SqlitePool,
    user_id: i64,
    folder_id: i64,
) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM folder_permissions WHERE user_id = ? AND folder_id = ?")
        .bind(user_id)
        .bind(folder_id)
        .execute(pool)
        .await?;
    removed(done.rows_affected())
}

/// A second grant of the same database is a `Conflict`; a missing user or
/// database is `NotFound`.
pub async fn grant_database(
    pool: &SqlitePool,
    user_id: i64,
    project_id: i64,
) -> Result<(), StoreError> {
    sqlx::query("INSERT INTO project_permissions (user_id, project_id) VALUES (?, ?)")
        .bind(user_id)
        .bind(project_id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn revoke_database(
    pool: &SqlitePool,
    user_id: i64,
    project_id: i64,
) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM project_permissions WHERE user_id = ? AND project_id = ?")
        .bind(user_id)
        .bind(project_id)
        .execute(pool)
        .await?;
    removed(done.rows_affected())
}

fn removed(rows: u64) -> Result<(), StoreError> {
    if rows == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

pub async fn for_user(pool: &SqlitePool, user_id: i64) -> Result<UserPermissions, StoreError> {
    let folders: Vec<FolderPermission> =
        sqlx::query_as("SELECT * FROM folder_permissions WHERE user_id = ? ORDER BY folder_id")
            .bind(user_id)
            .fetch_all(pool)
            .await?;
    let databases: Vec<DatabasePermission> =
        sqlx::query_as("SELECT * FROM project_permissions WHERE user_id = ? ORDER BY project_id")
            .bind(user_id)
            .fetch_all(pool)
            .await?;
    Ok(UserPermissions { folders, databases })
}
