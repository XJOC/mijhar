use sqlx::SqlitePool;

use crate::error::StoreError;
use crate::models::{FolderPermission, ProjectPermission, UserPermissions};

/// A second grant for the same user and project is a `Conflict`; a missing
/// user or project is `NotFound`.
pub async fn grant_project(pool: &SqlitePool, perm: &ProjectPermission) -> Result<(), StoreError> {
    sqlx::query(
        "INSERT INTO project_permissions (user_id, project_id, all_folders, can_browse_tables) \
         VALUES (?, ?, ?, ?)",
    )
    .bind(perm.user_id)
    .bind(perm.project_id)
    .bind(perm.all_folders)
    .bind(perm.can_browse_tables)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn update_project(pool: &SqlitePool, perm: &ProjectPermission) -> Result<(), StoreError> {
    let done = sqlx::query(
        "UPDATE project_permissions SET all_folders = ?, can_browse_tables = ? \
         WHERE user_id = ? AND project_id = ?",
    )
    .bind(perm.all_folders)
    .bind(perm.can_browse_tables)
    .bind(perm.user_id)
    .bind(perm.project_id)
    .execute(pool)
    .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

/// Removes the project grant and, in the same transaction, the user's grants
/// on that project's folders, so a later re-grant starts clean.
pub async fn revoke_project(
    pool: &SqlitePool,
    user_id: i64,
    project_id: i64,
) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    sqlx::query(
        "DELETE FROM folder_permissions WHERE user_id = ? \
         AND folder_id IN (SELECT id FROM folders WHERE project_id = ?)",
    )
    .bind(user_id)
    .bind(project_id)
    .execute(&mut *tx)
    .await?;
    let done = sqlx::query("DELETE FROM project_permissions WHERE user_id = ? AND project_id = ?")
        .bind(user_id)
        .bind(project_id)
        .execute(&mut *tx)
        .await?;
    if done.rows_affected() == 0 {
        // Dropping `tx` rolls back the folder deletes.
        return Err(StoreError::NotFound);
    }
    tx.commit().await?;
    Ok(())
}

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
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

pub async fn for_user(pool: &SqlitePool, user_id: i64) -> Result<UserPermissions, StoreError> {
    let projects: Vec<ProjectPermission> =
        sqlx::query_as("SELECT * FROM project_permissions WHERE user_id = ? ORDER BY project_id")
            .bind(user_id)
            .fetch_all(pool)
            .await?;
    let folders: Vec<FolderPermission> = sqlx::query_as(
        "SELECT fp.user_id, fp.folder_id, f.project_id FROM folder_permissions fp \
         JOIN folders f ON f.id = fp.folder_id WHERE fp.user_id = ? ORDER BY fp.folder_id",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;
    Ok(UserPermissions { projects, folders })
}
