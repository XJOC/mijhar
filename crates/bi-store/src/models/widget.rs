//! A card as the `cards` view reads it: where it sits, from `widgets`, and
//! what it shows, from its question.

use sqlx::FromRow;
use sqlx::types::chrono::NaiveDateTime;

use super::{ChartType, Place, SavedQuestion};
use crate::builder::BuilderDef;
use crate::error::StoreError;
use crate::json_fields::{self, DashboardFilter, VisualConfig};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Widget {
    pub id: i64,
    pub dashboard_id: i64,
    /// `None` on a dashboard without tabs; every widget has one on a dashboard with tabs.
    pub tab_id: Option<i64>,
    pub title: String,
    pub chart_type: ChartType,
    /// Stored as written; `bi-engine` checks it before it runs.
    pub sql_query: String,
    /// The text of a `Text` or `Heading` card, and `None` for every other type.
    pub body: Option<String>,
    pub visual_config: VisualConfig,
    /// The query behind a clicked mark, run with the mark's value as a
    /// condition; `None` means a click only filters the board.
    pub rows_sql: Option<String>,
    pub position: i64,
    pub width: i64,
    pub height: i64,
    /// `None` until its tab is arranged: the card then flows by `position`.
    pub place: Option<Place>,
    /// The database it reads from. `None` only on a text or heading card,
    /// which reads none.
    pub project_id: Option<i64>,
    /// The question the card was built from, kept beside its SQL. Only the
    /// `*_with_builder` reads fill it: every other read leaves the column
    /// unread and this `None`, since only an admin sees the definition.
    pub builder: Option<BuilderDef>,
    /// The saved question the card shows; `None` for a card with content of
    /// its own.
    pub question: Option<SavedQuestion>,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

/// A `cards` row as stored; `visual_config_json` becomes `Widget::visual_config`.
#[derive(FromRow)]
pub(crate) struct WidgetRow {
    id: i64,
    dashboard_id: i64,
    tab_id: Option<i64>,
    title: String,
    chart_type: ChartType,
    sql_query: String,
    body: Option<String>,
    visual_config_json: String,
    rows_sql: Option<String>,
    position: i64,
    width: i64,
    height: i64,
    grid_col: Option<i64>,
    grid_row: Option<i64>,
    project_id: Option<i64>,
    builder_json: Option<String>,
    saved_question_id: Option<i64>,
    saved_folder_id: Option<i64>,
    created_at: NaiveDateTime,
    updated_at: NaiveDateTime,
}

impl TryFrom<WidgetRow> for Widget {
    type Error = StoreError;

    fn try_from(row: WidgetRow) -> Result<Self, StoreError> {
        Ok(Self {
            id: row.id,
            dashboard_id: row.dashboard_id,
            tab_id: row.tab_id,
            title: row.title,
            chart_type: row.chart_type,
            sql_query: row.sql_query,
            body: row.body,
            visual_config: json_fields::decode(&row.visual_config_json)?,
            rows_sql: row.rows_sql,
            position: row.position,
            width: row.width,
            height: row.height,
            place: row
                .grid_col
                .zip(row.grid_row)
                .map(|(col, row)| Place { col, row }),
            project_id: row.project_id,
            builder: row
                .builder_json
                .as_deref()
                .map(json_fields::decode)
                .transpose()?,
            question: row
                .saved_question_id
                .zip(row.saved_folder_id)
                .map(|(id, folder_id)| SavedQuestion { id, folder_id }),
            created_at: row.created_at,
            updated_at: row.updated_at,
        })
    }
}

/// A widget with the folder of its dashboard, which decides who may see and
/// run it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WidgetInFolder {
    pub widget: Widget,
    pub folder_id: i64,
    /// The filters of the card's saved question, which a run takes as
    /// variables without a value where the dashboard has no filter of the
    /// name. Empty for a card with content of its own.
    pub question_filters: Vec<DashboardFilter>,
}

#[derive(FromRow)]
pub(crate) struct WidgetInFolderRow {
    #[sqlx(flatten)]
    widget: WidgetRow,
    folder_id: i64,
    question_filters_json: Option<String>,
}

impl TryFrom<WidgetInFolderRow> for WidgetInFolder {
    type Error = StoreError;

    fn try_from(row: WidgetInFolderRow) -> Result<Self, StoreError> {
        let filters = row.question_filters_json.as_deref();
        Ok(Self {
            widget: row.widget.try_into()?,
            folder_id: row.folder_id,
            question_filters: filters
                .map(json_fields::decode)
                .transpose()?
                .unwrap_or_default(),
        })
    }
}
