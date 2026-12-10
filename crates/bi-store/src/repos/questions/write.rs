//! Making, changing and deleting saved questions, and saving a card's own
//! question as one.

use sqlx::{SqliteConnection, SqlitePool};

use super::content::{self, Content};
use crate::builder::BuilderDef;
use crate::error::{self, StoreError};
use crate::json_fields::{self, DashboardFilter, VisualConfig};
use crate::models::{ChartType, Question, QuestionRow};
use crate::repos::widgets::begin_save;

/// Saved questions one installation holds.
pub const MAX_SAVED: i64 = 5000;

/// The editable fields of a saved question.
#[derive(Debug, Clone)]
pub struct QuestionInput {
    pub folder_id: i64,
    pub project_id: i64,
    pub title: String,
    pub chart_type: ChartType,
    pub sql_query: String,
    pub builder: Option<BuilderDef>,
    pub rows_sql: Option<String>,
    pub visual_config: VisualConfig,
    pub filters: Vec<DashboardFilter>,
}

impl QuestionInput {
    fn content(&self) -> Content<'_> {
        Content {
            project_id: self.project_id,
            title: &self.title,
            chart_type: self.chart_type,
            sql_query: &self.sql_query,
            builder: self.builder.as_ref(),
            rows_sql: self.rows_sql.as_deref(),
            visual_config: &self.visual_config,
        }
    }
}

/// A missing folder or project is `NotFound`, and a question past
/// `MAX_SAVED` is `Conflict`.
pub async fn create(pool: &SqlitePool, input: &QuestionInput) -> Result<Question, StoreError> {
    let mut tx = begin_save(pool).await?;
    room_for_one(&mut tx).await?;
    let folder = Some(input.folder_id);
    let id = content::insert(&mut tx, folder, &input.filters, &input.content()).await?;
    let question = read(&mut tx, id).await?;
    tx.commit().await?;
    Ok(question)
}

/// Writes the question and returns it with the ids of the cards that show it.
/// A missing question, folder or project is `NotFound`.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    input: &QuestionInput,
) -> Result<(Question, Vec<i64>), StoreError> {
    let mut tx = begin_save(pool).await?;
    read(&mut tx, id).await?;
    let folder = Some(input.folder_id);
    content::update(&mut tx, id, folder, &input.filters, &input.content()).await?;
    let cards = sqlx::query_scalar("SELECT id FROM widgets WHERE question_id = ?")
        .bind(id)
        .fetch_all(&mut *tx)
        .await?;
    let question = read(&mut tx, id).await?;
    tx.commit().await?;
    Ok((question, cards))
}

/// A question a dashboard shows is `QuestionInUse`, and nothing changes.
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM questions WHERE id = ? AND folder_id IS NOT NULL")
        .bind(id)
        .execute(pool)
        .await
        .map_err(|err| match error::restricted(err) {
            StoreError::NotEmpty => StoreError::QuestionInUse,
            other => other,
        })?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

/// Saves the card's own question in `folder_id` with `filters`. The card keeps
/// its id, and so its alerts. A card that shows a saved question already is
/// `Conflict`, a text or heading card `InvalidInput`.
pub async fn save_card(
    pool: &SqlitePool,
    widget_id: i64,
    folder_id: i64,
    filters: &[DashboardFilter],
) -> Result<(), StoreError> {
    let mut tx = begin_save(pool).await?;
    let found: Option<(Option<i64>, Option<i64>)> = sqlx::query_as(
        "SELECT w.question_id, q.folder_id FROM widgets w \
         LEFT JOIN questions q ON q.id = w.question_id WHERE w.id = ?",
    )
    .bind(widget_id)
    .fetch_optional(&mut *tx)
    .await?;
    let id = match found.ok_or(StoreError::NotFound)? {
        (None, _) => return Err(StoreError::InvalidInput),
        (Some(_), Some(_)) => return Err(StoreError::Conflict),
        (Some(id), None) => id,
    };
    room_for_one(&mut tx).await?;
    sqlx::query(
        "UPDATE questions SET folder_id = ?, filters_json = ?, updated_at = datetime('now') \
         WHERE id = ?",
    )
    .bind(folder_id)
    .bind(json_fields::encode(&filters)?)
    .bind(id)
    .execute(&mut *tx)
    .await
    .map_err(error::invalid_reference)?;
    tx.commit().await?;
    Ok(())
}

async fn room_for_one(conn: &mut SqliteConnection) -> Result<(), StoreError> {
    let saved: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM questions WHERE folder_id IS NOT NULL")
            .fetch_one(conn)
            .await?;
    if saved < MAX_SAVED {
        Ok(())
    } else {
        Err(StoreError::Conflict)
    }
}

async fn read(conn: &mut SqliteConnection, id: i64) -> Result<Question, StoreError> {
    let row: Option<QuestionRow> =
        sqlx::query_as("SELECT * FROM questions WHERE id = ? AND folder_id IS NOT NULL")
            .bind(id)
            .fetch_optional(conn)
            .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}
