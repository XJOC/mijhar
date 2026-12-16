//! What a user's role grants: folders, which hold for everything under them,
//! and databases. What they open is decided by the caller (`rbac.rs` in
//! `bi-server`).

use sqlx::{Sqlite, SqliteConnection, SqlitePool, Transaction};

use crate::error::StoreError;
use crate::json_fields;
use crate::models::{DatabaseGrant, Role, UserPermissions};

// Reviews cover roles (even empty ones), their grants and their membership.
pub(crate) async fn advance_revision(tx: &mut Transaction<'_, Sqlite>) -> Result<(), StoreError> {
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(&mut **tx)
        .await?;
    Ok(())
}

/// General grants only. An absent grant says nothing about source protection.
pub async fn for_user(pool: &SqlitePool, user_id: i64) -> Result<UserPermissions, StoreError> {
    for_user_in(&mut *pool.acquire().await?, user_id).await
}

pub async fn for_user_in(
    conn: &mut SqliteConnection,
    user_id: i64,
) -> Result<UserPermissions, StoreError> {
    // One statement pins both kinds of grant to the same SQLite snapshot,
    // including when the caller already owns a transaction.
    let rows = sqlx::query_as::<_, GrantRow>(
        "WITH current_role AS (SELECT role_id FROM user_roles WHERE user_id = ?)
         SELECT rf.folder_id AS id, 1 AS is_folder, rf.can_build, 0 AS builder_only, 0 AS is_active
         FROM current_role JOIN role_folders rf USING (role_id)
         UNION ALL
         SELECT rp.project_id, 0, 0, rp.builder_only, p.is_active
         FROM current_role JOIN role_projects rp USING (role_id)
         JOIN projects p ON p.id = rp.project_id
         LEFT JOIN field_sources fs ON fs.project_id = rp.project_id
         LEFT JOIN role_field_scopes sc ON sc.role_id = rp.role_id
                                       AND sc.project_id = rp.project_id
         WHERE (fs.project_id IS NULL AND sc.project_id IS NULL)
            OR (fs.suspended = 0 AND fs.source_revision > 0
                AND sc.mode = 'all' AND sc.selection_json IS NULL
                AND rp.builder_only IN (0, 1))
         ORDER BY id",
    )
    .bind(user_id)
    .fetch_all(conn)
    .await?;

    let mut grants = UserPermissions::default();
    for row in rows {
        if row.is_folder {
            grants.folders.push(row.id);
            if row.can_build {
                grants.build_folders.push(row.id);
            }
        } else {
            grants.databases.push(DatabaseGrant {
                project_id: row.id,
                builder_only: row.builder_only,
                is_active: row.is_active,
            });
        }
    }
    Ok(grants)
}

#[derive(sqlx::FromRow)]
struct GrantRow {
    id: i64,
    is_folder: bool,
    can_build: bool,
    builder_only: bool,
    is_active: bool,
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
