use sqlx::{AssertSqlSafe, Sqlite, SqliteExecutor, SqlitePool, Transaction};

use crate::builder::BuilderDef;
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
    /// The question the card was built from, or `None` for a card written
    /// as SQL. Whether it is allowed on this type of card, and whether it is
    /// valid, is `widget_rules::content_fits`; callers ask it first.
    pub builder: Option<BuilderDef>,
}

/// The `widgets` columns every read returns, in `WidgetRow` order but for
/// `builder_json`, which `select_list` adds.
const COLUMNS: [&str; 15] = [
    "id",
    "dashboard_id",
    "tab_id",
    "title",
    "chart_type",
    "sql_query",
    "body",
    "visual_config_json",
    "position",
    "width",
    "height",
    "project_id",
    "rows_sql",
    "created_at",
    "updated_at",
];

/// The columns of a widget row, each prefixed with `alias` (`""` or `"w."`).
/// Without the builder the column is not named, so SQLite never reads it.
/// The text is built from constants only, so it is safe to run as SQL.
fn select_list(alias: &str, with_builder: bool) -> String {
    let mut list: Vec<String> = COLUMNS
        .iter()
        .map(|name| format!("{alias}{name}"))
        .collect();
    list.push(if with_builder {
        format!("{alias}builder_json")
    } else {
        "NULL AS builder_json".to_owned()
    });
    list.join(", ")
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
         position, width, height, project_id, tab_id, body, rows_sql, builder_json) VALUES (?1, \
         ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULLIF(?9, (SELECT f.project_id FROM dashboards d \
         JOIN folders f ON f.id = d.folder_id WHERE d.id = ?1)), ?10, ?11, ?12, ?13) RETURNING *",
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
    .bind(builder_json(input)?)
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
         tab_id = ?9, body = ?10, rows_sql = ?11, builder_json = ?12, \
         updated_at = datetime('now') WHERE id = ?13 RETURNING *",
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
    .bind(builder_json(input)?)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?;
    let widget = row.ok_or(StoreError::NotFound)?.try_into()?;
    tx.commit().await?;
    Ok(widget)
}

/// The widgets of one dashboard in grid order, without their builder
/// definitions: the column is not read.
pub async fn list(pool: &SqlitePool, dashboard_id: i64) -> Result<Vec<Widget>, StoreError> {
    list_as(pool, dashboard_id, false).await
}

/// `list` with each card's builder definition, for admins.
pub async fn list_with_builder(
    pool: &SqlitePool,
    dashboard_id: i64,
) -> Result<Vec<Widget>, StoreError> {
    list_as(pool, dashboard_id, true).await
}

async fn list_as(
    pool: &SqlitePool,
    dashboard_id: i64,
    with_builder: bool,
) -> Result<Vec<Widget>, StoreError> {
    let sql = format!(
        "SELECT {} FROM widgets WHERE dashboard_id = ? ORDER BY position, id",
        select_list("", with_builder)
    );
    let rows: Vec<WidgetRow> = sqlx::query_as(AssertSqlSafe(sql))
        .bind(dashboard_id)
        .fetch_all(pool)
        .await?;
    rows.into_iter().map(Widget::try_from).collect()
}

/// One widget with what running it needs: its folder for the permission
/// check and the project whose database runs it. The builder definition is
/// not read.
pub async fn get(pool: &SqlitePool, id: i64) -> Result<WidgetInProject, StoreError> {
    get_as(pool, id, false).await
}

/// `get` with the builder definition, for admins.
pub async fn get_with_builder(pool: &SqlitePool, id: i64) -> Result<WidgetInProject, StoreError> {
    get_as(pool, id, true).await
}

async fn get_as(
    pool: &SqlitePool,
    id: i64,
    with_builder: bool,
) -> Result<WidgetInProject, StoreError> {
    let sql = format!(
        "SELECT {}, f.id AS folder_id, f.project_id AS dashboard_project_id FROM widgets w \
         JOIN dashboards d ON d.id = w.dashboard_id \
         JOIN folders f ON f.id = d.folder_id WHERE w.id = ?",
        select_list("w.", with_builder)
    );
    let row: Option<WidgetInProjectRow> = sqlx::query_as(AssertSqlSafe(sql))
        .bind(id)
        .fetch_optional(pool)
        .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

fn builder_json(input: &WidgetInput) -> Result<Option<String>, StoreError> {
    input.builder.as_ref().map(json_fields::encode).transpose()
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
