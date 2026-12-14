//! A stable view of the parts of a board a layout review depends on.
//! No project connection, SQL or result data belongs in the snapshot.

use serde::Serialize;
use sqlx::{FromRow, Sqlite, SqliteConnection, SqlitePool, Transaction};

use crate::StoreError;
use crate::models::ChartType;
use crate::repos::widgets;

pub const CARD_LIMIT: usize = 20_000;

#[derive(Serialize, FromRow)]
pub struct Card {
    pub id: i64,
    pub tab_id: Option<i64>,
    pub chart_type: ChartType,
    pub title: String,
    pub body: Option<String>,
    pub grid_col: Option<i64>,
    pub grid_row: Option<i64>,
    pub width: i64,
    pub height: i64,
    pub position: i64,
    question_id: Option<i64>,
}

#[derive(Serialize)]
pub struct Snapshot {
    pub id: i64,
    pub title: String,
    folder_id: i64,
    pub tabs: Vec<(i64, String)>,
    pub cards: Vec<Card>,
}

/// Fetch one extra row so a truncated list can never look like a unique match.
pub async fn list(pool: &SqlitePool, limit: i64) -> Result<Vec<(i64, String)>, StoreError> {
    Ok(
        sqlx::query_as("SELECT id, title FROM dashboards ORDER BY title, id LIMIT ?")
            .bind(limit.saturating_add(1))
            .fetch_all(pool)
            .await?,
    )
}

pub async fn begin_batch(pool: &SqlitePool) -> Result<Transaction<'static, Sqlite>, StoreError> {
    Ok(widgets::begin_save(pool).await?)
}

pub async fn get(conn: &mut SqliteConnection, id: i64) -> Result<Snapshot, StoreError> {
    let (title, folder_id) = sqlx::query_as("SELECT title, folder_id FROM dashboards WHERE id = ?")
        .bind(id)
        .fetch_optional(&mut *conn)
        .await?
        .ok_or(StoreError::NotFound)?;
    let tabs = sqlx::query_as(
        "SELECT id, name FROM dashboard_tabs WHERE dashboard_id = ? ORDER BY position, id LIMIT ?",
    )
    .bind(id)
    .bind(CARD_LIMIT as i64 + 1)
    .fetch_all(&mut *conn)
    .await?;
    let cards = sqlx::query_as(
        "SELECT c.id, c.tab_id, c.chart_type, c.title, c.body, c.grid_col, c.grid_row, \
         c.width, c.height, c.position, w.question_id FROM cards c JOIN widgets w ON c.id = w.id \
         WHERE c.dashboard_id = ? ORDER BY c.id LIMIT ?",
    )
    .bind(id)
    .bind(CARD_LIMIT as i64 + 1)
    .fetch_all(conn)
    .await?;
    Ok(Snapshot {
        id,
        title,
        folder_id,
        tabs,
        cards,
    })
}
