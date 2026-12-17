//! The quota applies to favorites the user can still open.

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
    add_visible(pool, user_id, dashboard_id, |_, _| true).await
}

/// Serialize the quota check with the insert, including concurrent requests.
pub async fn add_visible(
    pool: &SqlitePool,
    user_id: i64,
    dashboard_id: i64,
    visible: impl Fn(i64, i64) -> bool,
) -> Result<(), FavoriteError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let inserted = sqlx::query(
        "INSERT INTO favorites (user_id, dashboard_id) VALUES (?, ?) ON CONFLICT DO NOTHING",
    )
    .bind(user_id)
    .bind(dashboard_id)
    .execute(&mut *tx)
    .await?;
    if inserted.rows_affected() != 0 {
        let mut count = 0;
        let mut after = None::<i64>;
        loop {
            let page = sqlx::query_as::<_, (i64, i64)>(
                "SELECT f.dashboard_id, d.folder_id FROM favorites f
                 JOIN dashboards d ON d.id = f.dashboard_id
                 WHERE f.user_id = ?1 AND (?2 IS NULL OR f.dashboard_id > ?2)
                 ORDER BY f.dashboard_id LIMIT ?3",
            )
            .bind(user_id)
            .bind(after)
            .bind(MAX_PER_USER)
            .fetch_all(&mut *tx)
            .await?;
            let last = page.len() < MAX_PER_USER as usize;
            for (id, folder) in page {
                after = Some(id);
                if visible(id, folder) {
                    count += 1;
                    if count > MAX_PER_USER {
                        tx.rollback().await?;
                        return Err(FavoriteError::Full);
                    }
                }
            }
            if last {
                break;
            }
        }
    }
    tx.commit().await?;
    Ok(())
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
