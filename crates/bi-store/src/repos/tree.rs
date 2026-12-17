//! What the workspace tree reads in bulk. Queries cover all
//! the folders it is given, however many dashboards they hold, so the tree
//! costs the same number of queries for 5 dashboards and for 500.

use std::collections::HashMap;

use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, SqlitePool};

use crate::error::StoreError;
use crate::models::ChartType;

/// Cards a dashboard's outline shows.
pub const MAX_OUTLINE_CARDS: usize = 12;

/// A dashboard of the tree: no filters and no cards, only what a list shows.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct TreeDashboard {
    pub id: i64,
    pub folder_id: i64,
    pub title: String,
    pub updated_at: NaiveDateTime,
    /// Cards that run a query; text and heading cards are not counted.
    pub card_count: i64,
}

/// One card of an outline: its size on the grid and its type, read from the
/// columns alone, so no project database is asked.
#[derive(Debug, Clone, Copy, PartialEq, Eq, FromRow)]
pub struct OutlineCard {
    pub width: i64,
    pub height: i64,
    pub chart_type: ChartType,
}

#[derive(FromRow)]
struct OutlineRow {
    dashboard_id: i64,
    #[sqlx(flatten)]
    card: OutlineCard,
}

// The ids travel as one JSON array, so the statement is the same text and
// one prepared plan whatever the number of folders.
fn id_list(ids: &[i64]) -> String {
    let items: Vec<String> = ids.iter().map(i64::to_string).collect();
    format!("[{}]", items.join(","))
}

/// Apply the content decision before counting widgets or ranking outlines.
pub async fn dashboard_ids_in(
    pool: &SqlitePool,
    folder_ids: &[i64],
    visible: impl Fn(i64) -> bool,
) -> Result<Vec<i64>, StoreError> {
    let mut ids = sqlx::query_scalar(
        "SELECT id FROM dashboards WHERE folder_id IN (SELECT value FROM json_each(?))",
    )
    .bind(id_list(folder_ids))
    .fetch_all(pool)
    .await?;
    ids.retain(|&id| visible(id));
    Ok(ids)
}

/// The dashboards of the folders, by title.
pub async fn dashboards_in(
    pool: &SqlitePool,
    folder_ids: &[i64],
) -> Result<Vec<TreeDashboard>, StoreError> {
    dashboards_for(pool, folder_ids, None).await
}

pub async fn dashboards_for(
    pool: &SqlitePool,
    folder_ids: &[i64],
    dashboard_ids: Option<&[i64]>,
) -> Result<Vec<TreeDashboard>, StoreError> {
    let dashboards = sqlx::query_as(
        "SELECT d.id, d.folder_id, d.title, d.updated_at, \
                (SELECT COUNT(*) FROM widgets w \
                  WHERE w.dashboard_id = d.id AND w.question_id IS NOT NULL) \
                  AS card_count \
         FROM dashboards d \
         WHERE d.folder_id IN (SELECT value FROM json_each(?1)) \
           AND (?2 IS NULL OR d.id IN (SELECT value FROM json_each(?2))) \
         ORDER BY d.title, d.id",
    )
    .bind(id_list(folder_ids))
    .bind(dashboard_ids.map(id_list))
    .fetch_all(pool)
    .await?;
    Ok(dashboards)
}

/// The outline of each dashboard of the folders: the first
/// `MAX_OUTLINE_CARDS` cards by position, in the first tab when it has tabs.
/// A dashboard without cards has no entry.
pub async fn outlines_in(
    pool: &SqlitePool,
    folder_ids: &[i64],
) -> Result<HashMap<i64, Vec<OutlineCard>>, StoreError> {
    outlines_for(pool, folder_ids, None).await
}

pub async fn outlines_for(
    pool: &SqlitePool,
    folder_ids: &[i64],
    dashboard_ids: Option<&[i64]>,
) -> Result<HashMap<i64, Vec<OutlineCard>>, StoreError> {
    let rows: Vec<OutlineRow> = sqlx::query_as(
        "SELECT dashboard_id, width, height, chart_type FROM ( \
             SELECT w.dashboard_id, w.width, w.height, w.chart_type, \
                    ROW_NUMBER() OVER (PARTITION BY w.dashboard_id ORDER BY w.position, w.id) AS n \
             FROM cards w \
             JOIN dashboards d ON d.id = w.dashboard_id \
             WHERE d.folder_id IN (SELECT value FROM json_each(?1)) \
               AND (?2 IS NULL OR d.id IN (SELECT value FROM json_each(?2))) \
               AND (w.tab_id IS NULL OR w.tab_id = ( \
                    SELECT t.id FROM dashboard_tabs t WHERE t.dashboard_id = w.dashboard_id \
                    ORDER BY t.position, t.id LIMIT 1)) \
         ) WHERE n <= ?3 ORDER BY dashboard_id, n",
    )
    .bind(id_list(folder_ids))
    .bind(dashboard_ids.map(id_list))
    .bind(MAX_OUTLINE_CARDS as i64)
    .fetch_all(pool)
    .await?;
    let mut outlines: HashMap<i64, Vec<OutlineCard>> = HashMap::new();
    for row in rows {
        outlines.entry(row.dashboard_id).or_default().push(row.card);
    }
    Ok(outlines)
}

/// How many saved questions each folder holds directly; one without any has no
/// entry.
pub async fn question_counts_in(
    pool: &SqlitePool,
    folder_ids: &[i64],
) -> Result<HashMap<i64, i64>, StoreError> {
    question_counts_matching(pool, folder_ids, |_| true).await
}

pub async fn question_counts_matching(
    pool: &SqlitePool,
    folder_ids: &[i64],
    visible: impl Fn(i64) -> bool,
) -> Result<HashMap<i64, i64>, StoreError> {
    // Saved questions are bounded by questions::MAX_SAVED.
    let rows: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT folder_id, id FROM questions \
         WHERE folder_id IN (SELECT value FROM json_each(?))",
    )
    .bind(id_list(folder_ids))
    .fetch_all(pool)
    .await?;
    let mut counts = HashMap::new();
    for (folder, id) in rows {
        if visible(id) {
            *counts.entry(folder).or_default() += 1;
        }
    }
    Ok(counts)
}
