//! Making and changing saved questions, and saving a card's own question as
//! one. Deleting one is `repos::trash`'s.

use sqlx::{Sqlite, SqliteConnection, SqlitePool, Transaction};

use super::content::{self, Content};
use crate::builder::BuilderDef;
use crate::error::{self, StoreError};
use crate::json_fields::{self, DashboardFilter, VisualConfig};
use crate::models::{ChartType, Question, QuestionRow};
use crate::repos::{permissions, widgets};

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
    create_in(widgets::begin_save(pool).await?, input).await
}

pub async fn create_at(
    pool: &SqlitePool,
    input: &QuestionInput,
    revision: i64,
) -> Result<Question, StoreError> {
    create_in(begin_at(pool, revision).await?, input).await
}

async fn create_in(
    mut tx: Transaction<'_, Sqlite>,
    input: &QuestionInput,
) -> Result<Question, StoreError> {
    let id = insert(&mut tx, input).await?;
    let question = read(&mut tx, id).await?;
    tx.commit().await?;
    Ok(question)
}

pub(crate) async fn insert(
    conn: &mut SqliteConnection,
    input: &QuestionInput,
) -> Result<i64, StoreError> {
    room_for_one(conn).await?;
    content::insert(
        conn,
        Some(input.folder_id),
        &input.filters,
        &input.content(),
    )
    .await
}

/// Writes the question and returns it with the ids of the cards that show it.
/// A missing question, folder or project is `NotFound`.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    input: &QuestionInput,
) -> Result<(Question, Vec<i64>), StoreError> {
    update_in(widgets::begin_save(pool).await?, id, input).await
}

pub async fn update_at(
    pool: &SqlitePool,
    id: i64,
    input: &QuestionInput,
    revision: i64,
) -> Result<(Question, Vec<i64>), StoreError> {
    update_in(begin_at(pool, revision).await?, id, input).await
}

async fn update_in(
    mut tx: Transaction<'_, Sqlite>,
    id: i64,
    input: &QuestionInput,
) -> Result<(Question, Vec<i64>), StoreError> {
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

/// Saves the card's own question in `folder_id` with `filters`. The card keeps
/// its id, and so its alerts. A card that shows a saved question already is
/// `Conflict`, a text or heading card `InvalidInput`.
pub async fn save_card(
    pool: &SqlitePool,
    widget_id: i64,
    folder_id: i64,
    filters: &[DashboardFilter],
) -> Result<(), StoreError> {
    save_card_in(
        widgets::begin_save(pool).await?,
        widget_id,
        folder_id,
        filters,
    )
    .await
}

pub async fn save_card_at(
    pool: &SqlitePool,
    widget_id: i64,
    folder_id: i64,
    filters: &[DashboardFilter],
    revision: i64,
) -> Result<(), StoreError> {
    save_card_in(
        begin_at(pool, revision).await?,
        widget_id,
        folder_id,
        filters,
    )
    .await
}

async fn save_card_in(
    mut tx: Transaction<'_, Sqlite>,
    widget_id: i64,
    folder_id: i64,
    filters: &[DashboardFilter],
) -> Result<(), StoreError> {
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
        "UPDATE questions_all SET folder_id = ?, filters_json = ?, updated_at = datetime('now') \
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

async fn begin_at(
    pool: &SqlitePool,
    revision: i64,
) -> Result<Transaction<'static, Sqlite>, StoreError> {
    let mut tx = widgets::begin_save(pool).await?;
    permissions::require_revision(&mut tx, revision).await?;
    Ok(tx)
}

/// Those in the trash count too, so a restore is never refused.
async fn room_for_one(conn: &mut SqliteConnection) -> Result<(), StoreError> {
    let saved: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM questions_all WHERE folder_id IS NOT NULL")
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
