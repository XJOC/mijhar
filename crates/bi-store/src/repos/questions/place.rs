//! Putting a saved question on a dashboard: a new card, and the question's
//! filters the dashboard lacks, in one transaction.

use sqlx::{Sqlite, SqliteConnection, SqlitePool, Transaction};

use crate::error::StoreError;
use crate::json_fields::{self, DashboardFilter, PeriodConfig};
use crate::models::{Dashboard, Question, Widget};
use crate::repos::tabs::TabError;
use crate::repos::widgets::{WidgetInput, begin_widget_write, create_in};
use crate::repos::{dashboards, locks};

/// Adds the card `input`, which names the question, and appends each of
/// `filters` the dashboard has no filter named as (`json_fields::with_filters`).
/// Fails as `widgets::create` does, and then writes neither.
pub async fn add_to_dashboard(
    pool: &SqlitePool,
    dashboard_id: i64,
    input: &WidgetInput,
    filters: &[DashboardFilter],
) -> Result<Widget, TabError> {
    let tx = begin_widget_write(pool, None).await?;
    add_in(tx, dashboard_id, input, filters).await
}

pub async fn add_to_dashboard_at(
    pool: &SqlitePool,
    dashboard_id: i64,
    input: &WidgetInput,
    filters: &[DashboardFilter],
    revision: i64,
) -> Result<Widget, TabError> {
    let mut tx = begin_widget_write(pool, Some(revision)).await?;
    let id = input.question_id.ok_or(StoreError::InvalidInput)?;
    require_current(&mut tx, dashboard_id, id, filters, None).await?;
    add_in(tx, dashboard_id, input, filters).await
}

impl Question {
    /// Use the filters of the question that passed the placement checks.
    pub async fn place_on(
        &self,
        pool: &SqlitePool,
        board: &Dashboard,
        input: &WidgetInput,
        revision: i64,
        defaults_fit: impl Fn(&PeriodConfig) -> bool,
    ) -> Result<Widget, TabError> {
        let mut tx = begin_widget_write(pool, Some(revision)).await?;
        let id = input.question_id.ok_or(StoreError::InvalidInput)?;
        require_current(&mut tx, board.id, id, &self.filters, Some((self, board))).await?;
        let merged = json_fields::with_filters(&board.filters, &self.filters);
        if !dashboards::placement_filters_fit(&mut tx, board, &merged, defaults_fit).await? {
            return Err(StoreError::Conflict.into());
        }
        add_in(tx, board.id, input, &self.filters).await
    }
}

async fn add_in(
    mut tx: Transaction<'_, Sqlite>,
    dashboard_id: i64,
    input: &WidgetInput,
    filters: &[DashboardFilter],
) -> Result<Widget, TabError> {
    let card = create_in(&mut tx, dashboard_id, input).await?;
    copy_filters(&mut tx, dashboard_id, filters).await?;
    tx.commit().await?;
    Ok(card)
}

async fn require_current(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
    id: i64,
    filters: &[DashboardFilter],
    review: Option<(&Question, &Dashboard)>,
) -> Result<(), StoreError> {
    let current = super::get(&mut *conn, id).await?;
    if current.visual_config.period.is_some()
        || current.visual_config.board_link.is_some()
        || !locks::filters_are_independent(&current.filters)
        || !locks::filters_are_independent(filters)
        || review.is_some_and(|(saved, _)| saved.id != id)
    {
        return Err(StoreError::Conflict);
    }
    let pivot = current.visual_config.pivot_levels.is_some();
    // An ordinary question can still append filters to a period's board.
    if pivot
        || review.is_some_and(|(q, _)| q.visual_config.pivot_levels.is_some())
        || (!filters.is_empty() && has_scope(conn, dashboard_id).await?)
    {
        let (saved, board) = review.ok_or(StoreError::Conflict)?;
        if *saved != current || board.id != dashboard_id {
            return Err(StoreError::Conflict);
        }
        require_dashboard(conn, board).await?;
        if pivot {
            require_pivot_channel(conn, dashboard_id, None).await?;
        }
    }
    Ok(())
}

/// Narrow the snapshot comparison to boards whose filters feed a period
/// or a metric, including references to withdrawn metrics.
async fn has_scope(conn: &mut SqliteConnection, id: i64) -> Result<bool, StoreError> {
    Ok(sqlx::query_scalar(
        "SELECT EXISTS (
             SELECT 1 FROM widgets w JOIN questions_all q ON q.id = w.question_id
             WHERE w.dashboard_id = ? AND (
                 json_extract(q.visual_config_json, '$.period') IS NOT NULL
                 OR EXISTS (SELECT 1 FROM metric_uses WHERE widget_id = w.id)
             )
         )",
    )
    .bind(id)
    .fetch_one(conn)
    .await?)
}

pub(super) async fn require_dashboard(
    conn: &mut SqliteConnection,
    saved: &Dashboard,
) -> Result<(), StoreError> {
    match dashboards::get(conn, saved.id).await {
        Ok(current) if current == *saved => Ok(()),
        Ok(_) | Err(StoreError::NotFound) => Err(StoreError::Conflict),
        Err(error) => Err(error),
    }
}

/// A new placement has no alert of its own. Promotion keeps the existing
/// widget id, so an alert on it must be checked along with the board's mail.
pub(super) async fn require_pivot_channel(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
    widget_id: Option<i64>,
) -> Result<(), StoreError> {
    let held = locks::of_dashboard_in(conn, dashboard_id).await?;
    if held.schedule
        || held
            .alert_cards
            .iter()
            .any(|a| Some(a.widget_id) == widget_id)
    {
        return Err(StoreError::Conflict);
    }
    Ok(())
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
