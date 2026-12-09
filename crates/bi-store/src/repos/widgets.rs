use sqlx::{Sqlite, SqliteExecutor, SqlitePool, Transaction};

use crate::error::StoreError;
use crate::json_fields::{self, VisualConfig};
use crate::models::{ChartType, Widget, WidgetInProject, WidgetInProjectRow, WidgetRow};
use crate::repos::tabs::{self, TabError};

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
    /// The query behind a clicked mark; `None` for a card without rows and
    /// for every `Text` and `Heading` card.
    pub rows_sql: Option<String>,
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
///
/// The tab is judged against the dashboard's tabs in the transaction that
/// saves the widget, so two admins cannot leave a widget without a tab on a
/// dashboard that has them. A tab that breaks the rule is `Refused` and
/// nothing is written.
pub async fn create(
    pool: &SqlitePool,
    dashboard_id: i64,
    input: &WidgetInput,
) -> Result<Widget, TabError> {
    let mut tx = begin_save(pool).await?;
    tabs::check_card_tab(&mut tx, dashboard_id, input.tab_id).await?;
    let widget = insert(&mut *tx, dashboard_id, input).await?;
    tx.commit().await?;
    Ok(widget)
}

/// A transaction that takes SQLite's write lock at once. A deferred one
/// would read the tabs first and, if another admin changed them before the
/// write, fail with `SQLITE_BUSY_SNAPSHOT` (a 500) instead of waiting for
/// that change and judging the widget by the tabs it left.
async fn begin_save(pool: &SqlitePool) -> Result<Transaction<'static, Sqlite>, sqlx::Error> {
    pool.begin_with("BEGIN IMMEDIATE").await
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
         position, width, height, project_id, tab_id, body, rows_sql) VALUES (?1, ?2, ?3, ?4, ?5, \
         ?6, ?7, ?8, NULLIF(?9, (SELECT f.project_id FROM dashboards d \
         JOIN folders f ON f.id = d.folder_id WHERE d.id = ?1)), ?10, ?11, ?12) RETURNING *",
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
    .bind(&input.rows_sql)
    .fetch_one(executor)
    .await?;
    row.try_into()
}

/// A missing widget is `NotFound`, and so are a missing project and a missing
/// tab. A `width`, `height` or `body` outside its checks fails the schema's
/// `CHECK`, as in `create`, and so does a tab that breaks the tabs rule
/// (`Refused`, nothing written).
pub async fn update(pool: &SqlitePool, id: i64, input: &WidgetInput) -> Result<Widget, TabError> {
    let mut tx = begin_save(pool).await?;
    let dashboard_id: Option<i64> =
        sqlx::query_scalar("SELECT dashboard_id FROM widgets WHERE id = ?")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
    let dashboard_id = dashboard_id.ok_or(StoreError::NotFound)?;
    tabs::check_card_tab(&mut tx, dashboard_id, input.tab_id).await?;
    let row: Option<WidgetRow> = sqlx::query_as(
        "UPDATE widgets SET title = ?1, chart_type = ?2, sql_query = ?3, \
         visual_config_json = ?4, position = ?5, width = ?6, height = ?7, \
         project_id = NULLIF(?8, (SELECT f.project_id FROM dashboards d \
         JOIN folders f ON f.id = d.folder_id WHERE d.id = widgets.dashboard_id)), \
         tab_id = ?9, body = ?10, rows_sql = ?11, updated_at = datetime('now') \
         WHERE id = ?12 RETURNING *",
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
    .bind(&input.rows_sql)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?;
    let widget = row.ok_or(StoreError::NotFound)?.try_into()?;
    tx.commit().await?;
    Ok(widget)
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
