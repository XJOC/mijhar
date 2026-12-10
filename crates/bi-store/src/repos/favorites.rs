//! A user's favorite dashboards, at most `MAX_PER_USER` that are not in the
//! trash. Whether the user may open a dashboard is the caller's to check before
//! adding it.

use std::collections::HashSet;

use sqlx::SqlitePool;

use crate::error::StoreError;

/// Favorites one user may have.
pub const MAX_PER_USER: i64 = 50;

#[derive(Debug, thiserror::Error)]
pub enum FavoriteError {
    /// The user has `MAX_PER_USER` already, and this one is not among them.
    #[error("the user has the most favorites allowed")]
    Full,
    #[error(transparent)]
    Store(#[from] StoreError),
}

impl From<sqlx::Error> for FavoriteError {
    fn from(err: sqlx::Error) -> Self {
        Self::Store(err.into())
    }
}

/// Every favorite of the user, for marking the tree.
pub async fn ids(pool: &SqlitePool, user_id: i64) -> Result<HashSet<i64>, StoreError> {
    let ids = sqlx::query_scalar("SELECT dashboard_id FROM favorites WHERE user_id = ?")
        .bind(user_id)
        .fetch_all(pool)
        .await?;
    Ok(ids.into_iter().collect())
}

/// Adding one that is there already is not an error, even at the limit. A
/// dashboard that does not exist is `NotFound`.
pub async fn add(pool: &SqlitePool, user_id: i64, dashboard_id: i64) -> Result<(), FavoriteError> {
    // One statement checks the count and writes, so two requests at the
    // limit cannot both get in. A favorite whose dashboard is in the trash is
    // not counted: its user sees nothing of it to remove.
    let done = sqlx::query(
        "INSERT INTO favorites (user_id, dashboard_id) \
         SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM favorites f \
             JOIN dashboards d ON d.id = f.dashboard_id WHERE f.user_id = ?1) < ?3 \
         ON CONFLICT DO NOTHING",
    )
    .bind(user_id)
    .bind(dashboard_id)
    .bind(MAX_PER_USER)
    .execute(pool)
    .await?;
    if done.rows_affected() == 1 {
        return Ok(());
    }
    let there = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM favorites WHERE user_id = ? AND dashboard_id = ?",
    )
    .bind(user_id)
    .bind(dashboard_id)
    .fetch_one(pool)
    .await?;
    if there == 1 {
        Ok(())
    } else {
        Err(FavoriteError::Full)
    }
}

/// Removing one that is not a favorite is not an error.
pub async fn remove(pool: &SqlitePool, user_id: i64, dashboard_id: i64) -> Result<(), StoreError> {
    sqlx::query("DELETE FROM favorites WHERE user_id = ? AND dashboard_id = ?")
        .bind(user_id)
        .bind(dashboard_id)
        .execute(pool)
        .await?;
    Ok(())
}
