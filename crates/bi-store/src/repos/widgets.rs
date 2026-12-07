use sqlx::SqlitePool;

use crate::error::StoreError;
use crate::json_fields::{self, VisualConfig};
use crate::models::{ChartType, Widget, WidgetInProject, WidgetInProjectRow, WidgetRow};

/// The editable fields of a widget, for both create and update.
#[derive(Debug, Clone)]
pub struct WidgetInput {
    pub title: String,
    pub chart_type: ChartType,
    pub sql_query: String,
    pub visual_config: VisualConfig,
    pub position: i64,
    pub width: i64,
    pub height: i64,
}

/// A missing dashboard is `NotFound`. A `width` outside 1 to 4 or a `height`
/// outside 1 to 3 fails the schema's `CHECK`; callers validate them first to
/// answer with a clear code.
pub async fn create(
    pool: &SqlitePool,
    dashboard_id: i64,
    input: &WidgetInput,
) -> Result<Widget, StoreError> {
    let row: WidgetRow = sqlx::query_as(
        "INSERT INTO widgets (dashboard_id, title, chart_type, sql_query, visual_config_json, \
         position, width, height) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(dashboard_id)
    .bind(&input.title)
    .bind(input.chart_type)
    .bind(&input.sql_query)
    .bind(json_fields::encode(&input.visual_config)?)
    .bind(input.position)
    .bind(input.width)
    .bind(input.height)
    .fetch_one(pool)
    .await?;
    row.try_into()
}

/// A `width` or `height` outside its range fails the schema's `CHECK`, as in
/// `create`.
pub async fn update(pool: &SqlitePool, id: i64, input: &WidgetInput) -> Result<Widget, StoreError> {
    let row: Option<WidgetRow> = sqlx::query_as(
        "UPDATE widgets SET title = ?, chart_type = ?, sql_query = ?, visual_config_json = ?, \
         position = ?, width = ?, height = ?, updated_at = datetime('now') WHERE id = ? \
         RETURNING *",
    )
    .bind(&input.title)
    .bind(input.chart_type)
    .bind(&input.sql_query)
    .bind(json_fields::encode(&input.visual_config)?)
    .bind(input.position)
    .bind(input.width)
    .bind(input.height)
    .bind(id)
    .fetch_optional(pool)
    .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

/// The widgets of one dashboard in grid order.
pub async fn list(pool: &SqlitePool, dashboard_id: i64) -> Result<Vec<Widget>, StoreError> {
    let rows: Vec<WidgetRow> =
        sqlx::query_as("SELECT * FROM widgets WHERE dashboard_id = ? ORDER BY position, id")
            .bind(dashboard_id)
            .fetch_all(pool)
            .await?;
    rows.into_iter().map(Widget::try_from).collect()
}

/// One widget with what running it needs: its folder for the permission
/// check and its project for the database.
pub async fn get(pool: &SqlitePool, id: i64) -> Result<WidgetInProject, StoreError> {
    let row: Option<WidgetInProjectRow> = sqlx::query_as(
        "SELECT w.*, f.id AS folder_id, f.project_id FROM widgets w \
         JOIN dashboards d ON d.id = w.dashboard_id \
         JOIN folders f ON f.id = d.folder_id WHERE w.id = ?",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

/// Its query logs stay, with `widget_id` cleared (`ON DELETE SET NULL`).
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM widgets WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}
