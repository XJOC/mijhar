//! A question saved in a folder. The content of a card with a question of its
//! own is read as the card (`Widget`), never as this.

use sqlx::FromRow;
use sqlx::types::chrono::NaiveDateTime;

use super::ChartType;
use crate::builder::BuilderDef;
use crate::error::StoreError;
use crate::json_fields::{self, DashboardFilter, VisualConfig};

/// The saved question a card shows, and the folder that says who may open it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SavedQuestion {
    pub id: i64,
    pub folder_id: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Question {
    pub id: i64,
    pub folder_id: i64,
    /// The database it reads from.
    pub project_id: i64,
    pub title: String,
    pub chart_type: ChartType,
    /// Stored as written; `bi-engine` checks it before it runs.
    pub sql_query: String,
    pub builder: Option<BuilderDef>,
    pub rows_sql: Option<String>,
    pub visual_config: VisualConfig,
    /// In the shape of a dashboard's filters.
    pub filters: Vec<DashboardFilter>,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

/// A saved `questions` row as stored.
#[derive(FromRow)]
pub(crate) struct QuestionRow {
    id: i64,
    folder_id: i64,
    project_id: i64,
    title: String,
    chart_type: ChartType,
    sql_query: String,
    builder_json: Option<String>,
    rows_sql: Option<String>,
    visual_config_json: String,
    filters_json: String,
    created_at: NaiveDateTime,
    updated_at: NaiveDateTime,
}

impl TryFrom<QuestionRow> for Question {
    type Error = StoreError;

    fn try_from(row: QuestionRow) -> Result<Self, StoreError> {
        Ok(Self {
            id: row.id,
            folder_id: row.folder_id,
            project_id: row.project_id,
            title: row.title,
            chart_type: row.chart_type,
            sql_query: row.sql_query,
            builder: row
                .builder_json
                .as_deref()
                .map(json_fields::decode)
                .transpose()?,
            rows_sql: row.rows_sql,
            visual_config: json_fields::decode(&row.visual_config_json)?,
            filters: json_fields::decode(&row.filters_json)?,
            created_at: row.created_at,
            updated_at: row.updated_at,
        })
    }
}
