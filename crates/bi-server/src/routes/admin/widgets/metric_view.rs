use std::collections::HashSet;

use bi_store::StoreError;
use bi_store::models::Widget;
use futures_util::TryStreamExt;
use sqlx::SqlitePool;

use crate::error::AppError;

/// A withdrawn metric still owns its card. Read only the placement keys,
/// at most one per widget on this board, under the request's access revision.
pub(super) async fn linked_cards(
    pool: &SqlitePool,
    dashboard_id: i64,
    cards: &[Widget],
) -> Result<HashSet<i64>, AppError> {
    let linked: HashSet<i64> = sqlx::query_scalar::<_, i64>(
        "SELECT u.widget_id FROM widgets w JOIN metric_uses u ON u.widget_id = w.id
         WHERE w.dashboard_id = ?",
    )
    .bind(dashboard_id)
    .fetch(pool)
    .try_collect()
    .await
    .map_err(StoreError::from)?;

    // A missing reference must not turn an inert question into editable SQL.
    if cards.iter().any(|card| {
        !card.chart_type.is_text() && card.sql_query.trim().is_empty() && !linked.contains(&card.id)
    }) {
        return Err(AppError::Conflict);
    }
    Ok(linked)
}
