use std::collections::HashSet;

use sqlx::{SqliteExecutor, SqlitePool};

use crate::error::StoreError;
use crate::json_fields::{self, DashboardFilter};
use crate::models::{Dashboard, DashboardRow, DashboardSummary, Layout};
use crate::repos::widgets::WidgetInput;

/// The editable fields of a dashboard, for both create and update.
#[derive(Debug, Clone)]
pub struct DashboardInput {
    pub title: String,
    pub description: String,
    pub layout: Layout,
    pub filters: Vec<DashboardFilter>,
}

/// A missing folder is `NotFound`; a repeated filter name is `Conflict`.
pub async fn create(
    pool: &SqlitePool,
    folder_id: i64,
    input: &DashboardInput,
) -> Result<Dashboard, StoreError> {
    insert(pool, folder_id, input).await?.try_into()
}

/// Writes a dashboard and all its widgets in one transaction, so a failing
/// widget leaves neither behind. Fails as `create` and `widgets::create` do.
pub async fn create_with_widgets(
    pool: &SqlitePool,
    folder_id: i64,
    input: &DashboardInput,
    widgets: &[WidgetInput],
) -> Result<Dashboard, StoreError> {
    let mut tx = pool.begin().await?;
    let dashboard: Dashboard = insert(&mut *tx, folder_id, input).await?.try_into()?;
    // `widgets::create` takes the pool and cannot join this transaction, so
    // the insert is repeated here; keep its columns in step with it.
    for widget in widgets {
        sqlx::query(
            "INSERT INTO widgets (dashboard_id, title, chart_type, sql_query, \
             visual_config_json, position, width, height) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(dashboard.id)
        .bind(&widget.title)
        .bind(widget.chart_type)
        .bind(&widget.sql_query)
        .bind(json_fields::encode(&widget.visual_config)?)
        .bind(widget.position)
        .bind(widget.width)
        .bind(widget.height)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(dashboard)
}

async fn insert<'e>(
    executor: impl SqliteExecutor<'e>,
    folder_id: i64,
    input: &DashboardInput,
) -> Result<DashboardRow, StoreError> {
    let filters = filters_json(&input.filters)?;
    let row = sqlx::query_as(
        "INSERT INTO dashboards (folder_id, title, description, layout, filters_json) \
         VALUES (?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(folder_id)
    .bind(&input.title)
    .bind(&input.description)
    .bind(input.layout)
    .bind(filters)
    .fetch_one(executor)
    .await?;
    Ok(row)
}

/// A repeated filter name is `Conflict`.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    input: &DashboardInput,
) -> Result<Dashboard, StoreError> {
    let filters = filters_json(&input.filters)?;
    let row: Option<DashboardRow> = sqlx::query_as(
        "UPDATE dashboards SET title = ?, description = ?, layout = ?, filters_json = ?, \
         updated_at = datetime('now') WHERE id = ? RETURNING *",
    )
    .bind(&input.title)
    .bind(&input.description)
    .bind(input.layout)
    .bind(filters)
    .bind(id)
    .fetch_optional(pool)
    .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

/// Stored filters that no longer match `DashboardFilter` are an error.
pub async fn get(pool: &SqlitePool, id: i64) -> Result<Dashboard, StoreError> {
    let row: Option<DashboardRow> = sqlx::query_as("SELECT * FROM dashboards WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

/// The dashboards of one folder, for the workspace tree.
pub async fn list(pool: &SqlitePool, folder_id: i64) -> Result<Vec<DashboardSummary>, StoreError> {
    let dashboards =
        sqlx::query_as("SELECT id, title FROM dashboards WHERE folder_id = ? ORDER BY title, id")
            .bind(folder_id)
            .fetch_all(pool)
            .await?;
    Ok(dashboards)
}

/// Its widgets go with it (`ON DELETE CASCADE`).
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM dashboards WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

// Filter values reach the query by name, so two filters with one name would
// make it ambiguous which value is meant.
fn filters_json(filters: &[DashboardFilter]) -> Result<String, StoreError> {
    let mut names = HashSet::new();
    if !filters.iter().all(|f| names.insert(f.name.as_str())) {
        return Err(StoreError::Conflict);
    }
    json_fields::encode(&filters)
}
