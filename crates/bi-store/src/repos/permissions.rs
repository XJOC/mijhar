//! A user's grants: folders, which hold for everything under them, and
//! databases, which allow browsing their tables. What they open is decided by
//! the caller (`rbac.rs` in `bi-server`).

use sqlx::{FromRow, SqlitePool};

use crate::error::StoreError;
use crate::json_fields;
use crate::models::{DatabasePermission, FolderPermission, Role, UserPermissions};

/// A folder grant with whether its holder builds in it.
#[derive(FromRow)]
struct FolderAccess {
    #[sqlx(flatten)]
    grant: FolderPermission,
    can_build: bool,
}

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

/// What the user may do: their own grants together with their written role's,
/// each folder and database once. Every permission check reads this, so it
/// stays two queries. What a folder grant reaches is worked out by the caller.
pub async fn for_user(pool: &SqlitePool, user_id: i64) -> Result<UserPermissions, StoreError> {
    let folders: Vec<FolderAccess> = sqlx::query_as(
        "SELECT ?1 AS user_id, folder_id, MAX(can_build) AS can_build \
         FROM (SELECT folder_id, 0 AS can_build FROM folder_permissions WHERE user_id = ?1 \
               UNION ALL \
               SELECT rf.folder_id, rf.can_build FROM users u \
               JOIN role_folders rf ON rf.role_id = u.role_id WHERE u.id = ?1) \
         GROUP BY folder_id ORDER BY folder_id",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;
    let databases: Vec<DatabasePermission> = sqlx::query_as(
        "SELECT user_id, project_id FROM project_permissions WHERE user_id = ?1 \
         UNION \
         SELECT u.id, rp.project_id FROM users u \
         JOIN role_projects rp ON rp.role_id = u.role_id WHERE u.id = ?1 \
         ORDER BY project_id",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;
    let build_folders = folders
        .iter()
        .filter(|folder| folder.can_build)
        .map(|folder| folder.grant.folder_id)
        .collect();
    Ok(UserPermissions {
        folders: folders.into_iter().map(|folder| folder.grant).collect(),
        databases,
        build_folders,
    })
}

/// Every active user, by id, with whether they hold one of `folder_ids`, of
/// their own or through their written role. One query however many users there
/// are, and a row for each user whatever their grants number.
pub async fn active_users_holding(
    pool: &SqlitePool,
    folder_ids: &[i64],
) -> Result<Vec<(i64, Role, bool)>, StoreError> {
    let users = sqlx::query_as(
        "SELECT u.id, u.role, \
         EXISTS (SELECT 1 FROM folder_permissions p WHERE p.user_id = u.id \
                 AND p.folder_id IN (SELECT value FROM json_each(?1))) \
         OR EXISTS (SELECT 1 FROM role_folders r WHERE r.role_id = u.role_id \
                    AND r.folder_id IN (SELECT value FROM json_each(?1))) \
         FROM users u WHERE u.is_active ORDER BY u.id",
    )
    .bind(json_fields::encode(&folder_ids)?)
    .fetch_all(pool)
    .await?;
    Ok(users)
}

/// The grants made to the person themself, as stored: what the permissions
/// screen shows and edits. Nothing of their written role is in it.
pub async fn own(pool: &SqlitePool, user_id: i64) -> Result<UserPermissions, StoreError> {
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
    Ok(UserPermissions {
        folders,
        databases,
        build_folders: Vec::new(),
    })
}
