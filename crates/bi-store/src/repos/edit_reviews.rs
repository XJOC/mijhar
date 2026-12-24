//! Temporary, session-bound reviews. All decisions are made by the server
//! while holding the same write transaction as the receipt and both edits.

use serde::{Deserialize, Serialize};
use sqlx::types::chrono::Utc;
use sqlx::{FromRow, Sqlite, SqliteConnection, SqlitePool, Transaction};

use crate::error::StoreError;
use crate::json_fields;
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

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Receipt {
    id_hash: String,
    user_id: i64,
    request_hash: String,
    pub state_hash: String,
    expires_at: i64,
    pub applied: bool,
}

impl Receipt {
    fn matches(&self, key: &ReviewKey<'_>) -> bool {
        self.id_hash == key.id_hash
            && self.user_id == key.user_id
            && self.request_hash == key.request_hash
            && self.expires_at > Utc::now().timestamp()
    }
}

async fn load(conn: &mut SqliteConnection, id: &str) -> Result<Vec<Receipt>, StoreError> {
    let json: String = sqlx::query_scalar("SELECT edit_reviews_json FROM sessions WHERE id = ?")
        .bind(id)
        .fetch_one(conn)
        .await?;
    json_fields::decode(&json)
}

async fn save(
    conn: &mut SqliteConnection,
    id: &str,
    reviews: &[Receipt],
) -> Result<(), StoreError> {
    sqlx::query("UPDATE sessions SET edit_reviews_json = ? WHERE id = ?")
        .bind(json_fields::encode(&reviews)?)
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

async fn reclaim(conn: &mut SqliteConnection, now: i64) -> Result<(), StoreError> {
    // Only sessions with reviews participate. The global cap also bounds the
    // number of receipts we can reclaim during one request.
    let expired: Vec<(String, String)> = sqlx::query_as(
        "SELECT id, edit_reviews_json FROM sessions WHERE edit_reviews_json <> '[]' \
         AND EXISTS (SELECT 1 FROM json_each(edit_reviews_json) \
                     WHERE json_extract(value, '$.expires_at') <= ?) LIMIT 1024",
    )
    .bind(now)
    .fetch_all(&mut *conn)
    .await?;
    for (id, json) in expired {
        let mut rows: Vec<Receipt> = json_fields::decode(&json)?;
        rows.retain(|row| row.expires_at > now);
        save(conn, &id, &rows).await?;
    }
    Ok(())
}

pub async fn issue(
    conn: &mut SqliteConnection,
    key: &ReviewKey<'_>,
    state_hash: &str,
) -> Result<(), StoreError> {
    let now = Utc::now().timestamp();
    reclaim(conn, now).await?;
    let total: i64 = sqlx::query_scalar(
        "SELECT coalesce(sum(json_array_length(edit_reviews_json)), 0) \
         FROM sessions WHERE edit_reviews_json <> '[]'",
    )
    .fetch_one(&mut *conn)
    .await?;
    let mut rows = load(conn, key.session_id).await?;
    if rows.len() >= 16 || total >= 1024 {
        return Err(StoreError::Conflict);
    }
    rows.push(Receipt {
        id_hash: key.id_hash.to_owned(),
        user_id: key.user_id,
        request_hash: key.request_hash.to_owned(),
        state_hash: state_hash.to_owned(),
        expires_at: now + 600,
        applied: false,
    });
    save(conn, key.session_id, &rows).await
}

pub async fn find(conn: &mut SqliteConnection, key: &ReviewKey<'_>) -> Result<Receipt, StoreError> {
    load(conn, key.session_id)
        .await?
        .into_iter()
        .find(|row| row.matches(key))
        .ok_or(StoreError::Conflict)
}

pub async fn discard(pool: &SqlitePool, session_id: &str, id_hash: &str) -> Result<(), StoreError> {
    let mut tx = begin(pool).await?;
    discard_in(&mut tx, session_id, id_hash).await?;
    tx.commit().await?;
    Ok(())
}

/// Keep the caller's session and role check under the same writer lock.
pub async fn discard_in(
    conn: &mut SqliteConnection,
    session_id: &str,
    id_hash: &str,
) -> Result<(), StoreError> {
    let mut rows = load(conn, session_id).await?;
    let count = rows.len();
    rows.retain(|row| row.applied || row.id_hash != id_hash);
    if rows.len() != count {
        save(conn, session_id, &rows).await?;
    }
    Ok(())
}

/// The publication and receipt must commit or roll back together.
pub async fn consume(
    conn: &mut SqliteConnection,
    key: &ReviewKey<'_>,
    state_hash: &str,
) -> Result<(), StoreError> {
    mark_applied(conn, key, Some(state_hash)).await
}

async fn mark_applied(
    conn: &mut SqliteConnection,
    key: &ReviewKey<'_>,
    expected: Option<&str>,
) -> Result<(), StoreError> {
    let mut rows = load(conn, key.session_id).await?;
    let receipt = rows
        .iter_mut()
        .find(|row| row.matches(key) && !row.applied)
        .filter(|row| expected.is_none_or(|hash| row.state_hash == hash))
        .ok_or(StoreError::Conflict)?;
    receipt.applied = true;
    save(conn, key.session_id, &rows).await
}

pub async fn apply(
    conn: &mut SqliteConnection,
    key: &ReviewKey<'_>,
    question: Option<(i64, &str, ChartType)>,
    dashboard: Option<(i64, &str)>,
) -> Result<(), StoreError> {
    mark_applied(conn, key, None).await?;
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
