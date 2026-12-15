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

/// Returns the session only if it has not expired and its user is active.
pub async fn find_active<'e>(
    pool: impl SqliteExecutor<'e>,
    id: &str,
) -> Result<Option<ActiveSession>, StoreError> {
    let session = sqlx::query_as(
        "SELECT u.*, s.expires_at FROM sessions s JOIN user_accounts u ON u.id = s.user_id \
         WHERE s.id = ? AND s.expires_at > datetime('now') AND u.is_active = 1",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?;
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
