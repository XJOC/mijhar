//! The last dashboards and tables a user opened, newest first, at most
//! `MAX_PER_USER`. A row names its target by text with no key, so one that
//! was deleted since stays until the caller drops it on reading.

use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, SqlitePool};

use crate::error::StoreError;

/// Views kept per user.
pub const MAX_PER_USER: i64 = 8;

/// Matches the `CHECK` on `recent_views.kind`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type)]
#[sqlx(rename_all = "lowercase")]
pub enum Kind {
    Dashboard,
    Table,
}

/// A dashboard's `target` is its id as text; a table's is `<project_id>/<table>`.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct RecentView {
    pub kind: Kind,
    pub target: String,
    pub viewed_at: NaiveDateTime,
}

/// Newest first.
pub async fn list(pool: &SqlitePool, user_id: i64) -> Result<Vec<RecentView>, StoreError> {
    let views = sqlx::query_as(
        "SELECT kind, target, viewed_at FROM recent_views WHERE user_id = ? \
         ORDER BY viewed_at DESC LIMIT ?",
    )
    .bind(user_id)
    .bind(MAX_PER_USER)
    .fetch_all(pool)
    .await?;
    Ok(views)
}

/// Notes an opening: a target seen before moves to the front, and whatever
/// falls past the limit is deleted, both in one transaction.
pub async fn record(
    pool: &SqlitePool,
    user_id: i64,
    kind: Kind,
    target: &str,
) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    // Milliseconds, because two openings in one second would otherwise tie.
    sqlx::query(
        "INSERT INTO recent_views (user_id, kind, target, viewed_at) \
         VALUES (?, ?, ?, strftime('%Y-%m-%d %H:%M:%f', 'now')) \
         ON CONFLICT (user_id, kind, target) DO UPDATE SET viewed_at = excluded.viewed_at",
    )
    .bind(user_id)
    .bind(kind)
    .bind(target)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "DELETE FROM recent_views WHERE user_id = ?1 AND (kind, target) NOT IN ( \
             SELECT kind, target FROM recent_views WHERE user_id = ?1 \
             ORDER BY viewed_at DESC LIMIT ?2)",
    )
    .bind(user_id)
    .bind(MAX_PER_USER)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}
