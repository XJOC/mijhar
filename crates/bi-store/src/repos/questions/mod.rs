//! Saved questions: those with a folder. A question without one belongs to its
//! card and is read and written as the card (`repos::widgets`).
//!
//! Who may read or change one is the caller's to say (`rbac.rs` in
//! `bi-server`).

pub(crate) mod content;
mod place;
mod write;

use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, SqlitePool};

use crate::error::StoreError;
use crate::json_fields;
use crate::models::{ChartType, Question, QuestionRow};

pub use place::add_to_dashboard;
pub use write::{MAX_SAVED, QuestionInput, create, delete, save_card, update};

/// A saved question as a list shows it.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct QuestionSummary {
    pub id: i64,
    pub folder_id: i64,
    pub title: String,
    pub chart_type: ChartType,
    pub project_id: i64,
    pub updated_at: NaiveDateTime,
    /// Every dashboard that shows it, whoever may see it.
    pub dashboard_count: i64,
}

/// A dashboard that shows a question.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct QuestionDashboard {
    pub id: i64,
    pub folder_id: i64,
    pub title: String,
}

/// A missing question, and a card's own, are `NotFound`.
pub async fn get(pool: &SqlitePool, id: i64) -> Result<Question, StoreError> {
    let row: Option<QuestionRow> =
        sqlx::query_as("SELECT * FROM questions WHERE id = ? AND folder_id IS NOT NULL")
            .bind(id)
            .fetch_optional(pool)
            .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

/// The saved questions of the folders, by title.
pub async fn list(
    pool: &SqlitePool,
    folder_ids: &[i64],
) -> Result<Vec<QuestionSummary>, StoreError> {
    let questions = sqlx::query_as(
        "SELECT q.id, q.folder_id, q.title, q.chart_type, q.project_id, q.updated_at, \
                (SELECT COUNT(DISTINCT w.dashboard_id) FROM widgets w WHERE w.question_id = q.id) \
                  AS dashboard_count \
         FROM questions q \
         WHERE q.folder_id IN (SELECT value FROM json_each(?)) \
         ORDER BY q.title, q.id",
    )
    .bind(json_fields::encode(&folder_ids)?)
    .fetch_all(pool)
    .await?;
    Ok(questions)
}

/// The dashboards that show the question, by title.
pub async fn dashboards_of(
    pool: &SqlitePool,
    id: i64,
) -> Result<Vec<QuestionDashboard>, StoreError> {
    let dashboards = sqlx::query_as(
        "SELECT d.id, d.folder_id, d.title FROM dashboards d \
         WHERE d.id IN (SELECT dashboard_id FROM widgets WHERE question_id = ?) \
         ORDER BY d.title, d.id",
    )
    .bind(id)
    .fetch_all(pool)
    .await?;
    Ok(dashboards)
}
