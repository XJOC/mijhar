//! Saved questions: those with a folder. A question without one belongs to its
//! card and is read and written as the card (`repos::widgets`).
//!
//! Who may read or change one is the caller's to say (`rbac.rs` in
//! `bi-server`).

pub(crate) mod content;
mod place;
mod write;

use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, SqliteExecutor, SqlitePool};

use crate::error::StoreError;
use crate::json_fields;
use crate::models::{ChartType, Question, QuestionRow};

pub use place::{add_to_dashboard, add_to_dashboard_at};
pub(super) use write::insert;
pub use write::{
    MAX_SAVED, QuestionInput, create, create_at, save_card, save_card_at, update, update_at,
};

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
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct QuestionDashboard {
    pub id: i64,
    pub folder_id: i64,
    pub title: String,
}

/// A missing question, and a card's own, are `NotFound`.
pub async fn get<'e>(pool: impl SqliteExecutor<'e>, id: i64) -> Result<Question, StoreError> {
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

/// Where a question is shown.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ShownOn {
    /// The dashboards that show it, by title.
    pub dashboards: Vec<QuestionDashboard>,
    /// How many dashboards in the trash show it. They are not named.
    pub trashed: usize,
}

#[derive(FromRow)]
struct ShownRow {
    id: i64,
    folder_id: i64,
    title: String,
    trashed: bool,
}

/// The dashboards that show the question, those in the trash counted apart.
pub async fn dashboards_of(pool: &SqlitePool, id: i64) -> Result<ShownOn, StoreError> {
    let rows: Vec<ShownRow> = sqlx::query_as(
        "SELECT d.id, d.folder_id, d.title, d.trashed_at IS NOT NULL AS trashed \
         FROM dashboards_all d \
         WHERE d.id IN (SELECT dashboard_id FROM widgets WHERE question_id = ?) \
         ORDER BY d.title, d.id",
    )
    .bind(id)
    .fetch_all(pool)
    .await?;
    let mut shown = ShownOn::default();
    for row in rows {
        if row.trashed {
            shown.trashed += 1;
        } else {
            shown.dashboards.push(QuestionDashboard {
                id: row.id,
                folder_id: row.folder_id,
                title: row.title,
            });
        }
    }
    Ok(shown)
}

/// Include dashboards in the trash without reading their titles or dropping
/// placements beyond the first batch.
pub async fn all_placements_match(
    pool: &SqlitePool,
    question_id: i64,
    allowed: impl Fn(i64) -> bool,
) -> Result<bool, StoreError> {
    let mut tx = pool.begin().await?;
    let mut next = Some(i64::MIN);
    while let Some(start) = next {
        let boards = sqlx::query_scalar::<_, i64>(
            "SELECT DISTINCT dashboard_id FROM widgets
             WHERE question_id = ? AND dashboard_id >= ? ORDER BY dashboard_id LIMIT 128",
        )
        .bind(question_id)
        .bind(start)
        .fetch_all(&mut *tx)
        .await?;
        if !boards.iter().copied().all(&allowed) {
            return Ok(false);
        }
        if boards.len() < 128 {
            break;
        }
        next = boards.last().and_then(|id| id.checked_add(1));
    }
    tx.commit().await?;
    Ok(true)
}
