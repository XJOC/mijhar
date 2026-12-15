//! What a user's role grants: folders, which hold for everything under them,
//! and databases. What they open is decided by the caller (`rbac.rs` in
//! `bi-server`).

use sqlx::{SqliteConnection, SqlitePool};

use crate::error::StoreError;
use crate::json_fields;
use crate::models::{DatabaseGrant, Role, UserPermissions};

/// What the role the user holds grants. Every permission check reads this, so
/// it stays two queries. What a folder grant reaches is worked out by the
/// caller.
pub async fn for_user(pool: &SqlitePool, user_id: i64) -> Result<UserPermissions, StoreError> {
    for_user_in(&mut *pool.acquire().await?, user_id).await
}

pub async fn for_user_in(
    conn: &mut SqliteConnection,
    user_id: i64,
) -> Result<UserPermissions, StoreError> {
    let folders: Vec<(i64, bool)> = sqlx::query_as(
        "SELECT rf.folder_id, rf.can_build FROM user_roles ur \
         JOIN role_folders rf ON rf.role_id = ur.role_id \
         WHERE ur.user_id = ? ORDER BY rf.folder_id",
    )
    .bind(user_id)
    .fetch_all(&mut *conn)
    .await?;
    let databases: Vec<DatabaseGrant> = sqlx::query_as(
        "SELECT rp.project_id, rp.builder_only, p.is_active FROM user_roles ur \
         JOIN role_projects rp ON rp.role_id = ur.role_id \
         JOIN projects p ON p.id = rp.project_id \
         WHERE ur.user_id = ? ORDER BY rp.project_id",
    )
    .bind(user_id)
    .fetch_all(&mut *conn)
    .await?;
    let build_folders = folders
        .iter()
        .filter(|(_, can_build)| *can_build)
        .map(|&(folder_id, _)| folder_id)
        .collect();
    Ok(UserPermissions {
        folders: folders
            .into_iter()
            .map(|(folder_id, _)| folder_id)
            .collect(),
        databases,
        build_folders,
    })
}

/// Every active user, by id, with whether their role grants one of
/// `folder_ids`. One query however many users there are.
pub async fn active_users_holding<'e>(
    pool: impl sqlx::SqliteExecutor<'e>,
    folder_ids: &[i64],
) -> Result<Vec<(i64, Role, bool)>, StoreError> {
    let users = sqlx::query_as(
        "SELECT u.id, u.role, \
         EXISTS (SELECT 1 FROM role_folders r WHERE r.role_id = u.role_id \
                 AND r.folder_id IN (SELECT value FROM json_each(?1))) \
         FROM user_accounts u WHERE u.is_active ORDER BY u.id",
    )
    .bind(json_fields::encode(&folder_ids)?)
    .fetch_all(pool)
    .await?;
    Ok(users)
}
