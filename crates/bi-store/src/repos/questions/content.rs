//! The content columns of `questions`, written the same way for a card's own
//! question (no folder, no filters) and a saved one.

use sqlx::SqliteConnection;

use crate::builder::BuilderDef;
use crate::error::StoreError;
use crate::json_fields::{self, DashboardFilter, VisualConfig};
use crate::models::ChartType;

pub(crate) struct Content<'a> {
    pub project_id: i64,
    pub title: &'a str,
    pub chart_type: ChartType,
    pub sql_query: &'a str,
    pub builder: Option<&'a BuilderDef>,
    pub rows_sql: Option<&'a str>,
    pub visual_config: &'a VisualConfig,
}

/// Returns the id. A missing project or folder is `NotFound`.
pub(crate) async fn insert(
    conn: &mut SqliteConnection,
    folder_id: Option<i64>,
    filters: &[DashboardFilter],
    content: &Content<'_>,
) -> Result<i64, StoreError> {
    let id = sqlx::query_scalar(
        "INSERT INTO questions_all (folder_id, filters_json, project_id, title, chart_type, \
         sql_query, builder_json, rows_sql, visual_config_json) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
    )
    .bind(folder_id)
    .bind(json_fields::encode(&filters)?)
    .bind(content.project_id)
    .bind(content.title)
    .bind(content.chart_type)
    .bind(content.sql_query)
    .bind(builder_json(content)?)
    .bind(content.rows_sql)
    .bind(json_fields::encode(content.visual_config)?)
    .fetch_one(conn)
    .await?;
    Ok(id)
}

/// A missing question is `NotFound`, and so are a missing project and folder.
pub(crate) async fn update(
    conn: &mut SqliteConnection,
    id: i64,
    folder_id: Option<i64>,
    filters: &[DashboardFilter],
    content: &Content<'_>,
) -> Result<(), StoreError> {
    let done = sqlx::query(
        "UPDATE questions_all SET folder_id = ?, filters_json = ?, project_id = ?, title = ?, \
         chart_type = ?, sql_query = ?, builder_json = ?, rows_sql = ?, visual_config_json = ?, \
         updated_at = datetime('now') WHERE id = ?",
    )
    .bind(folder_id)
    .bind(json_fields::encode(&filters)?)
    .bind(content.project_id)
    .bind(content.title)
    .bind(content.chart_type)
    .bind(content.sql_query)
    .bind(builder_json(content)?)
    .bind(content.rows_sql)
    .bind(json_fields::encode(content.visual_config)?)
    .bind(id)
    .execute(conn)
    .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

fn builder_json(content: &Content<'_>) -> Result<Option<String>, StoreError> {
    content.builder.map(json_fields::encode).transpose()
}
