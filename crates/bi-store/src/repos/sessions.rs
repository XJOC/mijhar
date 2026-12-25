mod admin;

pub use admin::AdminStamp;
use sqlx::types::chrono::NaiveDateTime;
use sqlx::{SqliteExecutor, SqlitePool};

use crate::error::StoreError;
use crate::models::ActiveSession;

/// Stores a session. The caller generates `id`; `expires_at` is UTC.
pub async fn create(
    pool: &SqlitePool,
    id: &str,
    user_id: i64,
    expires_at: NaiveDateTime,
) -> Result<(), StoreError> {
    sqlx::query("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)")
        .bind(id)
        .bind(user_id)
        .bind(expires_at)
        .execute(pool)
        .await?;
    Ok(())
}

/// `create` for someone who just proved a password, only while its hash is
/// still `verified` and the account active. One statement, so a new password,
/// which ends the sessions of the old one, cannot fall between the check and
/// the insert.
pub async fn create_verified(
    pool: &SqlitePool,
    id: &str,
    user_id: i64,
    verified: &str,
    expires_at: NaiveDateTime,
) -> Result<bool, StoreError> {
    let created = sqlx::query(
        "INSERT INTO sessions (id, user_id, expires_at) \
         SELECT ?, id, ? FROM users WHERE id = ? AND is_active = 1 AND password_hash = ?",
    )
    .bind(id)
    .bind(expires_at)
    .bind(user_id)
    .bind(verified)
    .execute(pool)
    .await?;
    Ok(created.rows_affected() == 1)
}

const ACTIVE: &str = "SELECT u.*, s.expires_at FROM sessions s JOIN user_accounts u ON u.id = s.user_id \
     WHERE s.id = ? AND s.expires_at > datetime('now') AND u.is_active = 1";

#[derive(sqlx::FromRow)]
pub struct SessionAccess {
    #[sqlx(flatten)]
    pub session: ActiveSession,
    pub revision: i64,
}

/// Read the role and revision in one SQLite snapshot.
pub async fn find_active_access(
    pool: &SqlitePool,
    id: &str,
) -> Result<Option<SessionAccess>, StoreError> {
    find_active_access_in(pool, id).await
}

async fn find_active_access_in<'e>(
    executor: impl SqliteExecutor<'e>,
    id: &str,
) -> Result<Option<SessionAccess>, StoreError> {
    let mut query = sqlx::QueryBuilder::new("SELECT a.*, f.revision FROM (");
    query
        .push(ACTIVE)
        .push(") a JOIN field_state f ON f.id = 1");
    Ok(query
        .build_query_as()
        .bind(id)
        .fetch_optional(executor)
        .await?)
}

/// Returns the session only if it has not expired and its user is active.
pub async fn find_active<'e>(
    pool: impl SqliteExecutor<'e>,
    id: &str,
) -> Result<Option<ActiveSession>, StoreError> {
    let session = sqlx::query_as(ACTIVE).bind(id).fetch_optional(pool).await?;
    Ok(session)
}

/// Deleting a session that no longer exists is not an error: logout must
/// succeed even after cleanup removed the row.
pub async fn delete(pool: &SqlitePool, id: &str) -> Result<(), StoreError> {
    sqlx::query("DELETE FROM sessions WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}
