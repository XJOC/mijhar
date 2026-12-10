//! The names the search index reads in bulk: one query for the dashboards and
//! one for the cards of all the folders given, however many they hold. No SQL,
//! settings or text of a card is read.

use sqlx::{FromRow, SqlitePool};

use crate::error::StoreError;
use crate::json_fields;
use crate::models::ChartType;

#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct NamedDashboard {
    pub id: i64,
    pub folder_id: i64,
    pub title: String,
}

/// A card that runs a query.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct NamedCard {
    pub id: i64,
    pub dashboard_id: i64,
    pub title: String,
    pub chart_type: ChartType,
}

/// The dashboards of the folders, by title.
pub async fn dashboards_in(
    pool: &SqlitePool,
    folder_ids: &[i64],
) -> Result<Vec<NamedDashboard>, StoreError> {
    let dashboards = sqlx::query_as(
        "SELECT id, folder_id, title FROM dashboards \
         WHERE folder_id IN (SELECT value FROM json_each(?)) \
         ORDER BY title, id",
    )
    .bind(json_fields::encode(&folder_ids)?)
    .fetch_all(pool)
    .await?;
    Ok(dashboards)
}

/// The first `limit` query cards of the folders' dashboards: dashboards in the
/// order `dashboards_in` gives them, each one's cards by position.
pub async fn cards_in(
    pool: &SqlitePool,
    folder_ids: &[i64],
    limit: usize,
) -> Result<Vec<NamedCard>, StoreError> {
    let cards = sqlx::query_as(
        "SELECT w.id, w.dashboard_id, w.title, w.chart_type \
         FROM widgets w \
         JOIN dashboards d ON d.id = w.dashboard_id \
         WHERE d.folder_id IN (SELECT value FROM json_each(?)) \
           AND w.chart_type NOT IN ('text', 'heading') \
         ORDER BY d.title, d.id, w.position, w.id \
         LIMIT ?",
    )
    .bind(json_fields::encode(&folder_ids)?)
    .bind(i64::try_from(limit).unwrap_or(i64::MAX))
    .fetch_all(pool)
    .await?;
    Ok(cards)
}
