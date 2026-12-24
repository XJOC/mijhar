//! Making and changing saved questions, and saving a card's own question as
//! one. Deleting one is `repos::trash`'s.

use sqlx::{Sqlite, SqliteConnection, SqlitePool, Transaction};

use super::content::{self, Content};
use crate::builder::BuilderDef;
use crate::error::{self, StoreError};
use crate::json_fields::{self, DashboardFilter, VisualConfig};
use crate::models::{ChartType, Dashboard, Question, Widget, WidgetRow};
use crate::repos::{catalog, dashboards, locks, permissions, widgets};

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
    /// The caller compared every placement under this same writer lock.
    /// A different definition cannot inherit that review, even within a second.
    pub async fn update_reviewed(
        &self,
        mut tx: Transaction<'_, Sqlite>,
        saved: &Question,
        revision: i64,
    ) -> Result<(Question, Vec<i64>), StoreError> {
        permissions::require_revision(&mut tx, revision).await?;
        if self.visual_config.period.is_some()
            || self.visual_config.board_link.is_some()
            || !locks::filters_are_independent(&self.filters)
        {
            return Err(StoreError::Conflict);
        }
        match super::get(&mut *tx, saved.id).await {
            Ok(current) if current == *saved => {}
            Ok(_) | Err(StoreError::NotFound) => return Err(StoreError::Conflict),
            Err(error) => return Err(error),
        }
        update_in(tx, saved.id, self).await
    }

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
    let question = super::get(&mut *tx, id).await?;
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
    let mut tx = widgets::begin_save(pool).await?;
    super::get(&mut *tx, id).await?;
    update_in(tx, id, input).await
}

pub async fn update_at(
    pool: &SqlitePool,
    id: i64,
    input: &QuestionInput,
    revision: i64,
) -> Result<(Question, Vec<i64>), StoreError> {
    let mut tx = begin_at(pool, revision).await?;
    let current = super::get(&mut *tx, id).await?;
    // An ordinary request did not review placements. Do not let it overwrite
    // a generated question that appeared during the authorization checks.
    if generated(&current.visual_config) || generated(&input.visual_config) {
        return Err(StoreError::Conflict);
    }
    update_in(tx, id, input).await
}

fn generated(visual: &VisualConfig) -> bool {
    visual.pivot_levels.is_some() || visual.period.is_some()
}

async fn update_in(
    mut tx: Transaction<'_, Sqlite>,
    id: i64,
    input: &QuestionInput,
) -> Result<(Question, Vec<i64>), StoreError> {
    let folder = Some(input.folder_id);
    content::update(&mut tx, id, folder, &input.filters, &input.content()).await?;
    let cards = sqlx::query_scalar("SELECT id FROM widgets WHERE question_id = ?")
        .bind(id)
        .fetch_all(&mut *tx)
        .await?;
    let question = super::get(&mut *tx, id).await?;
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
    let mut tx = begin_at(pool, revision).await?;
    require_promotable(&mut tx, widget_id, filters, None).await?;
    save_card_in(tx, widget_id, folder_id, filters).await
}

impl Widget {
    /// A private pivot was validated with its builder and the board's filters.
    /// Keep those inputs pinned until its question becomes shared.
    pub async fn save_as_question_at(
        &self,
        pool: &SqlitePool,
        board: &Dashboard,
        folder_id: i64,
        filters: &[DashboardFilter],
        revision: i64,
    ) -> Result<(), StoreError> {
        let mut tx = begin_at(pool, revision).await?;
        require_promotable(&mut tx, self.id, filters, Some((self, board))).await?;
        save_card_in(tx, self.id, folder_id, filters).await
    }
}

async fn require_promotable(
    conn: &mut SqliteConnection,
    widget_id: i64,
    filters: &[DashboardFilter],
    review: Option<(&Widget, &Dashboard)>,
) -> Result<(), StoreError> {
    let row: WidgetRow = sqlx::query_as("SELECT * FROM cards WHERE id = ?")
        .bind(widget_id)
        .fetch_optional(&mut *conn)
        .await?
        .ok_or(StoreError::NotFound)?;
    let current = Widget::try_from(row)?;
    if current.visual_config.period.is_some()
        || current.visual_config.board_link.is_some()
        || !locks::filters_are_independent(filters)
        || catalog::metric_use_in(conn, widget_id).await?.is_some()
        || (!current.chart_type.is_text() && current.sql_query.trim().is_empty())
    {
        return Err(StoreError::Conflict);
    }
    if current.visual_config.pivot_levels.is_some()
        || review.is_some_and(|(saved, _)| generated(&saved.visual_config))
    {
        let (saved, board) = review.ok_or(StoreError::Conflict)?;
        if current != *saved || current.dashboard_id != board.id {
            return Err(StoreError::Conflict);
        }
        super::place::require_dashboard(conn, board).await?;
        super::place::require_pivot_channel(conn, board.id, Some(widget_id)).await?;
    } else if !filters.is_empty() {
        // A copied name may have become a child since the query was reviewed.
        // An unrelated pair on the same board does not prevent promotion.
        let board = dashboards::get(conn, current.dashboard_id).await?;
        if board
            .filters
            .iter()
            .any(|f| f.depends_on.is_some() && filters.iter().any(|copied| copied.name == f.name))
        {
            return Err(StoreError::Conflict);
        }
    }
    Ok(())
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
