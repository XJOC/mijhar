//! Cards. A card's place is a `widgets` row and what a query card shows is its
//! question's, so every read goes through the `cards` view, and a write of a
//! card with a question of its own writes both (`write`).

mod write;

use sqlx::{AssertSqlSafe, SqliteConnection, SqliteExecutor, SqlitePool};

use crate::builder::BuilderDef;
use crate::error::StoreError;
use crate::json_fields::VisualConfig;
use crate::models::{ChartType, Widget, WidgetInFolder, WidgetInFolderRow, WidgetRow};

pub(crate) use write::{begin_save, begin_widget_write, create_in, insert};
pub use write::{create, create_at, delete, delete_at, update, update_at};

/// The editable fields of a widget, for both create and update.
#[derive(Debug, Clone)]
pub struct WidgetInput {
    /// The saved question the card places, for a card that shows one. Its
    /// content is the question's, so the content fields below are not written:
    /// only the tab, the position and the size. The question of a card does not
    /// change after it is made.
    pub question_id: Option<i64>,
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
    /// The database it reads from: every card that runs a query names one,
    /// and a text or heading card none. `widget_rules::content_fits` checks
    /// it, like the rest of what the type says the card carries.
    pub project_id: Option<i64>,
    /// The question the card was built from, or `None` for a card written
    /// as SQL. Whether it is allowed on this type of card, and whether it is
    /// valid, is `widget_rules::content_fits`; callers ask it first.
    pub builder: Option<BuilderDef>,
}

impl WidgetInput {
    /// A card that places the saved question `question_id`.
    pub fn placing(
        question_id: i64,
        tab_id: Option<i64>,
        position: i64,
        width: i64,
        height: i64,
    ) -> Self {
        Self {
            question_id: Some(question_id),
            tab_id,
            position,
            width,
            height,
            title: String::new(),
            chart_type: ChartType::Table,
            sql_query: String::new(),
            body: None,
            visual_config: VisualConfig::default(),
            rows_sql: None,
            project_id: None,
            builder: None,
        }
    }
}

/// The `cards` columns every read returns, in `WidgetRow` order but for
/// `builder_json`, which `select_list` adds.
const COLUMNS: [&str; 19] = [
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
    "grid_col",
    "grid_row",
    "project_id",
    "rows_sql",
    "saved_question_id",
    "saved_folder_id",
    "created_at",
    "updated_at",
];

/// The columns of a card row, each prefixed with `alias` (`""` or `"w."`).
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

/// The widgets of one dashboard in grid order, without their builder
/// definitions: the column is not read.
pub async fn list(pool: &SqlitePool, dashboard_id: i64) -> Result<Vec<Widget>, StoreError> {
    list_as(pool, dashboard_id, false).await
}

/// `list` with each card's builder definition, for admins.
pub async fn list_with_builder<'e>(
    pool: impl SqliteExecutor<'e>,
    dashboard_id: i64,
) -> Result<Vec<Widget>, StoreError> {
    list_as(pool, dashboard_id, true).await
}

async fn list_as<'e>(
    pool: impl SqliteExecutor<'e>,
    dashboard_id: i64,
    with_builder: bool,
) -> Result<Vec<Widget>, StoreError> {
    let sql = format!(
        "SELECT {} FROM cards WHERE dashboard_id = ? ORDER BY position, id",
        select_list("", with_builder)
    );
    let rows: Vec<WidgetRow> = sqlx::query_as(AssertSqlSafe(sql))
        .bind(dashboard_id)
        .fetch_all(pool)
        .await?;
    rows.into_iter().map(Widget::try_from).collect()
}

/// One widget with the folder of its dashboard, for the permission check, and
/// the filters of its saved question, for a run. The builder definition is not
/// read.
pub async fn get(pool: &SqlitePool, id: i64) -> Result<WidgetInFolder, StoreError> {
    get_as(pool, id, false).await
}

/// `get` with the builder definition, for admins.
pub async fn get_with_builder(pool: &SqlitePool, id: i64) -> Result<WidgetInFolder, StoreError> {
    get_as(pool, id, true).await
}

async fn get_as(
    pool: &SqlitePool,
    id: i64,
    with_builder: bool,
) -> Result<WidgetInFolder, StoreError> {
    // The view leads the join, so SQLite reads one card through its keys.
    let sql = format!(
        "SELECT {}, d.folder_id, \
         (SELECT filters_json FROM questions WHERE id = w.saved_question_id) \
         AS question_filters_json \
         FROM cards w JOIN dashboards d ON d.id = w.dashboard_id WHERE w.id = ?",
        select_list("w.", with_builder)
    );
    let row: Option<WidgetInFolderRow> = sqlx::query_as(AssertSqlSafe(sql))
        .bind(id)
        .fetch_optional(pool)
        .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

/// One card with its builder definition, as a write returns it.
async fn read(conn: &mut SqliteConnection, id: i64) -> Result<Widget, StoreError> {
    let sql = format!("SELECT {} FROM cards WHERE id = ?", select_list("", true));
    let row: Option<WidgetRow> = sqlx::query_as(AssertSqlSafe(sql))
        .bind(id)
        .fetch_optional(conn)
        .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}
