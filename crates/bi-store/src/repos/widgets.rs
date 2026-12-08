use sqlx::{SqliteExecutor, SqlitePool};

use crate::error::StoreError;
use crate::json_fields::{self, VisualConfig};
use crate::models::{ChartType, Widget, WidgetInProject, WidgetInProjectRow, WidgetRow};

/// The editable fields of a widget, for both create and update.
#[derive(Debug, Clone)]
pub struct WidgetInput {
    /// The tab of its dashboard that holds it; the tabs rule lives in `repos::tabs`.
    pub tab_id: Option<i64>,
    pub title: String,
    pub chart_type: ChartType,
    pub sql_query: String,
    /// The text of a `Text` or `Heading` card; `None` for every other type.
    pub body: Option<String>,
    pub visual_config: VisualConfig,
    pub position: i64,
    pub width: i64,
    pub height: i64,
    /// The project it reads from; `None` means its dashboard's. Naming the
    /// dashboard's project is the same as `None`, and is stored that way.
    pub project_id: Option<i64>,
}

/// A missing dashboard is `NotFound`, and so are a missing project and a missing
/// tab. A `width` outside 1 to 4, a `height` outside 1 to 3 or a `body` that
/// breaks the text and heading checks fails the schema's `CHECK`; callers
/// validate them first to answer with a clear code.
pub async fn create(
    pool: &SqlitePool,
    dashboard_id: i64,
    input: &WidgetInput,
) -> Result<Widget, StoreError> {
    insert(pool, dashboard_id, input).await
}

/// `create` on any executor, so a dashboard and its widgets can be written
/// in one transaction.
pub(crate) async fn insert<'e>(
    executor: impl SqliteExecutor<'e>,
    dashboard_id: i64,
    input: &WidgetInput,
) -> Result<Widget, StoreError> {
    // `NULLIF` keeps the dashboard's own project out of the column, so one
    // state never has two shapes.
    let row: WidgetRow = sqlx::query_as(
        "INSERT INTO widgets (dashboard_id, title, chart_type, sql_query, visual_config_json, \
         position, width, height, project_id, tab_id, body) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, \
         ?8, NULLIF(?9, (SELECT f.project_id FROM dashboards d \
         JOIN folders f ON f.id = d.folder_id WHERE d.id = ?1)), ?10, ?11) RETURNING *",
    )
    .bind(dashboard_id)
    .bind(&input.title)
    .bind(input.chart_type)
    .bind(&input.sql_query)
    .bind(json_fields::encode(&input.visual_config)?)
    .bind(input.position)
    .bind(input.width)
    .bind(input.height)
    .bind(input.project_id)
    .bind(input.tab_id)
    .bind(&input.body)
    .fetch_one(executor)
    .await?;
    row.try_into()
}

/// A missing widget is `NotFound`, and so are a missing project and a missing
/// tab. A `width`, `height` or `body` outside its checks fails the schema's
/// `CHECK`, as in `create`.
pub async fn update(pool: &SqlitePool, id: i64, input: &WidgetInput) -> Result<Widget, StoreError> {
    let row: Option<WidgetRow> = sqlx::query_as(
        "UPDATE widgets SET title = ?1, chart_type = ?2, sql_query = ?3, \
         visual_config_json = ?4, position = ?5, width = ?6, height = ?7, \
         project_id = NULLIF(?8, (SELECT f.project_id FROM dashboards d \
         JOIN folders f ON f.id = d.folder_id WHERE d.id = widgets.dashboard_id)), \
         tab_id = ?9, body = ?10, updated_at = datetime('now') WHERE id = ?11 RETURNING *",
    )
    .bind(&input.title)
    .bind(input.chart_type)
    .bind(&input.sql_query)
    .bind(json_fields::encode(&input.visual_config)?)
    .bind(input.position)
    .bind(input.width)
    .bind(input.height)
    .bind(input.project_id)
    .bind(input.tab_id)
    .bind(&input.body)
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
/// check and the project whose database runs it.
pub async fn get(pool: &SqlitePool, id: i64) -> Result<WidgetInProject, StoreError> {
    let row: Option<WidgetInProjectRow> = sqlx::query_as(
        "SELECT w.*, f.id AS folder_id, f.project_id AS dashboard_project_id FROM widgets w \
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
