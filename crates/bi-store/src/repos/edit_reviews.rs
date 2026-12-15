//! Temporary, session-bound reviews. All decisions are made by the server
//! while holding the same write transaction as the receipt and both edits.

use serde::Serialize;
use sqlx::{FromRow, Sqlite, SqliteConnection, SqlitePool, Transaction};

use crate::error::StoreError;
use crate::models::ChartType;
use crate::repos::widgets::begin_save;

pub async fn begin(pool: &SqlitePool) -> Result<Transaction<'static, Sqlite>, StoreError> {
    Ok(begin_save(pool).await?)
}

/// Private input to the server's fingerprint. Never returned to the browser.
#[derive(FromRow, Serialize)]
pub struct Placement {
    pub widget_id: i64,
    pub dashboard_id: i64,
    pub folder_id: i64,
    pub title: String,
    pub trashed: bool,
    tab_id: Option<i64>,
    position: i64,
    width: i64,
    height: i64,
    grid_col: Option<i64>,
    grid_row: Option<i64>,
}

pub async fn placements(
    conn: &mut SqliteConnection,
    question_id: i64,
) -> Result<Vec<Placement>, StoreError> {
    // A partial list would let a change beyond the cutoff go unreviewed.
    const MAX_PLACEMENTS: i64 = 2048;
    let rows = sqlx::query_as(
        "SELECT w.id AS widget_id, w.dashboard_id, w.tab_id, w.position, w.width, w.height, \
                w.grid_col, w.grid_row, d.folder_id, d.title, d.trashed_at IS NOT NULL AS trashed \
         FROM widgets w JOIN dashboards_all d ON d.id = w.dashboard_id \
         WHERE w.question_id = ? ORDER BY w.dashboard_id, w.id LIMIT ?",
    )
    .bind(question_id)
    .bind(MAX_PLACEMENTS + 1)
    .fetch_all(conn)
    .await?;
    if rows.len() > MAX_PLACEMENTS as usize {
        return Err(StoreError::InvalidInput);
    }
    Ok(rows)
}

pub struct ReviewKey<'a> {
    pub id_hash: &'a str,
    pub session_id: &'a str,
    pub user_id: i64,
    pub request_hash: &'a str,
}

#[derive(FromRow)]
pub struct Receipt {
    pub state_hash: String,
    pub applied: bool,
}

pub async fn issue(
    conn: &mut SqliteConnection,
    key: &ReviewKey<'_>,
    state_hash: &str,
) -> Result<(), StoreError> {
    sqlx::query("DELETE FROM edit_reviews WHERE expires_at <= datetime('now')")
        .execute(&mut *conn)
        .await?;
    // Bound both the per-session and the installation-wide backlog. Keep
    // successful receipts for the full retry window, even under load.
    let inserted = sqlx::query(
        "INSERT INTO edit_reviews(id_hash, session_id, user_id, request_hash, state_hash) \
         SELECT ?1, ?2, ?3, ?4, ?5 WHERE \
         (SELECT count(*) FROM edit_reviews WHERE session_id = ?2) < 16 \
         AND (SELECT count(*) FROM edit_reviews) < 1024",
    )
    .bind(key.id_hash)
    .bind(key.session_id)
    .bind(key.user_id)
    .bind(key.request_hash)
    .bind(state_hash)
    .execute(conn)
    .await?;
    if inserted.rows_affected() != 1 {
        return Err(StoreError::Conflict);
    }
    Ok(())
}

pub async fn find(conn: &mut SqliteConnection, key: &ReviewKey<'_>) -> Result<Receipt, StoreError> {
    sqlx::query_as(
        "SELECT state_hash, applied FROM edit_reviews \
         WHERE id_hash = ? AND session_id = ? AND user_id = ? AND request_hash = ? \
         AND expires_at > datetime('now')",
    )
    .bind(key.id_hash)
    .bind(key.session_id)
    .bind(key.user_id)
    .bind(key.request_hash)
    .fetch_optional(conn)
    .await?
    .ok_or(StoreError::Conflict)
}

pub async fn discard(pool: &SqlitePool, session_id: &str, id_hash: &str) -> Result<(), StoreError> {
    sqlx::query("DELETE FROM edit_reviews WHERE id_hash = ? AND session_id = ? AND applied = 0")
        .bind(id_hash)
        .bind(session_id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn apply(
    conn: &mut SqliteConnection,
    key: &ReviewKey<'_>,
    question: Option<(i64, &str, ChartType)>,
    dashboard: Option<(i64, &str)>,
) -> Result<(), StoreError> {
    let claimed = sqlx::query(
        "UPDATE edit_reviews SET applied = 1 WHERE id_hash = ? AND applied = 0 \
         AND expires_at > datetime('now')",
    )
    .bind(key.id_hash)
    .execute(&mut *conn)
    .await?;
    if claimed.rows_affected() != 1 {
        return Err(StoreError::Conflict);
    }
    if let Some((id, title, chart)) = question {
        sqlx::query(
            "UPDATE questions_all SET title = ?, chart_type = ?, updated_at = datetime('now') \
             WHERE id = ? AND folder_id IS NOT NULL AND trashed_at IS NULL RETURNING id",
        )
        .bind(title)
        .bind(chart)
        .bind(id)
        .fetch_one(&mut *conn)
        .await?;
    }
    if let Some((id, description)) = dashboard {
        sqlx::query(
            "UPDATE dashboards_all SET description = ?, updated_at = datetime('now') \
             WHERE id = ? AND trashed_at IS NULL RETURNING id",
        )
        .bind(description)
        .bind(id)
        .fetch_one(conn)
        .await?;
    }
    Ok(())
}
