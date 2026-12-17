//! Putting a saved question on a dashboard: a new card, and the question's
//! filters the dashboard lacks, in one transaction.

use sqlx::{SqliteConnection, SqlitePool};

use crate::error::StoreError;
use crate::json_fields::{self, DashboardFilter};
use crate::models::Widget;
use crate::repos::tabs::TabError;
use crate::repos::widgets::{WidgetInput, begin_widget_write, create_in};

/// Adds the card `input`, which names the question, and appends each of
/// `filters` the dashboard has no filter named as (`json_fields::with_filters`).
/// Fails as `widgets::create` does, and then writes neither.
pub async fn add_to_dashboard(
    pool: &SqlitePool,
    dashboard_id: i64,
    input: &WidgetInput,
    filters: &[DashboardFilter],
) -> Result<Widget, TabError> {
    add_to_dashboard_with_revision(pool, dashboard_id, input, filters, None).await
}

pub async fn add_to_dashboard_at(
    pool: &SqlitePool,
    dashboard_id: i64,
    input: &WidgetInput,
    filters: &[DashboardFilter],
    revision: i64,
) -> Result<Widget, TabError> {
    add_to_dashboard_with_revision(pool, dashboard_id, input, filters, Some(revision)).await
}

async fn add_to_dashboard_with_revision(
    pool: &SqlitePool,
    dashboard_id: i64,
    input: &WidgetInput,
    filters: &[DashboardFilter],
    revision: Option<i64>,
) -> Result<Widget, TabError> {
    let mut tx = begin_widget_write(pool, revision).await?;
    let card = create_in(&mut tx, dashboard_id, input).await?;
    copy_filters(&mut tx, dashboard_id, filters).await?;
    tx.commit().await?;
    Ok(card)
}

async fn copy_filters(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
    added: &[DashboardFilter],
) -> Result<(), StoreError> {
    let stored: String = sqlx::query_scalar("SELECT filters_json FROM dashboards WHERE id = ?")
        .bind(dashboard_id)
        .fetch_one(&mut *conn)
        .await?;
    let own: Vec<DashboardFilter> = json_fields::decode(&stored)?;
    let all = json_fields::with_filters(&own, added);
    if all.len() == own.len() {
        return Ok(());
    }
    sqlx::query(
        "UPDATE dashboards_all SET filters_json = ?, updated_at = datetime('now') WHERE id = ?",
    )
    .bind(json_fields::encode(&all)?)
    .bind(dashboard_id)
    .execute(conn)
    .await?;
    Ok(())
}
