//! Deletes for the periodic cleanup task, which runs in `bi-server`.

use sqlx::SqlitePool;

use crate::error::StoreError;

/// Returns the number of sessions removed.
pub async fn delete_expired_sessions(pool: &SqlitePool) -> Result<u64, StoreError> {
    let done = sqlx::query("DELETE FROM sessions WHERE expires_at <= datetime('now')")
        .execute(pool)
        .await?;
    Ok(done.rows_affected())
}

/// Removes query logs older than 90 days and returns how many were removed.
pub async fn delete_old_query_logs(pool: &SqlitePool) -> Result<u64, StoreError> {
    let done = sqlx::query("DELETE FROM query_logs WHERE created_at < datetime('now', '-90 days')")
        .execute(pool)
        .await?;
    Ok(done.rows_affected())
}

/// Removes alert events and report runs older than 90 days, and returns how
/// many rows went. They are history kept for the screens, not for the logic.
pub async fn delete_old_history(pool: &SqlitePool) -> Result<u64, StoreError> {
    let events =
        sqlx::query("DELETE FROM alert_events WHERE created_at < datetime('now', '-90 days')")
            .execute(pool)
            .await?;
    let runs =
        sqlx::query("DELETE FROM report_runs WHERE started_at < datetime('now', '-90 days')")
            .execute(pool)
            .await?;
    Ok(events.rows_affected() + runs.rows_affected())
}
