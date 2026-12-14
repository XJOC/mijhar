//! A reviewed draft creates its questions, dashboard and placements together.

use serde::Serialize;
use sqlx::{SqliteConnection, SqlitePool};

use super::arrangement::Spot;
use super::dashboards::{self, DashboardInput};
use super::questions::{self, QuestionInput};
use super::widgets::{self, WidgetInput};
use crate::StoreError;
use crate::json_fields;
use crate::models::Dashboard;

pub struct DraftCard {
    pub question: QuestionInput,
    pub position: i64,
    pub width: i64,
    pub height: i64,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Imported {
    pub dashboard_id: i64,
    pub question_ids: Vec<i64>,
}

pub const MAX_CARDS: usize = 24;

/// Serialize the receipt check with writes, including a concurrent retry
/// whose first response may never have reached the browser.
pub async fn save(
    pool: &SqlitePool,
    user_id: i64,
    fingerprint: &str,
    dashboard: &DashboardInput,
    cards: &[DraftCard],
) -> Result<Imported, StoreError> {
    let first = cards.first().ok_or(StoreError::InvalidInput)?;
    let folder = first.question.folder_id;
    let project = first.question.project_id;
    if cards.len() > MAX_CARDS
        || cards
            .iter()
            .any(|c| c.question.folder_id != folder || c.question.project_id != project)
    {
        return Err(StoreError::InvalidInput);
    }

    let mut tx = widgets::begin_save(pool).await?;
    if let Some(saved) = previous(&mut tx, user_id, fingerprint, folder, project).await? {
        tx.commit().await?;
        return Ok(saved);
    }
    let board: Dashboard = dashboards::insert(&mut *tx, folder, dashboard)
        .await?
        .try_into()?;
    let mut ids = Vec::with_capacity(cards.len());
    for card in cards {
        let id = questions::insert(&mut tx, &card.question).await?;
        let widget = WidgetInput::placing(id, None, card.position, card.width, card.height);
        widgets::insert(&mut tx, board.id, &widget, Spot::unplaced(card.position)).await?;
        ids.push(id);
    }
    sqlx::query(
        "INSERT INTO draft_imports (user_id, fingerprint, dashboard_id, question_ids_json) \
         VALUES (?, ?, ?, ?)",
    )
    .bind(user_id)
    .bind(fingerprint)
    .bind(board.id)
    .bind(json_fields::encode(&ids)?)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Imported {
        dashboard_id: board.id,
        question_ids: ids,
    })
}

// A retry must not disclose IDs that have moved outside the reviewed folder.
async fn previous(
    conn: &mut SqliteConnection,
    user_id: i64,
    fingerprint: &str,
    folder: i64,
    project: i64,
) -> Result<Option<Imported>, StoreError> {
    let row: Option<(i64, String, bool)> = sqlx::query_as(
        "SELECT r.dashboard_id, r.question_ids_json, \
         EXISTS(SELECT 1 FROM dashboards WHERE id = r.dashboard_id AND folder_id = ?) \
         AND NOT EXISTS (SELECT 1 FROM json_each(r.question_ids_json) ids \
             WHERE NOT EXISTS (SELECT 1 FROM questions q WHERE q.id = ids.value \
                 AND q.folder_id = ? AND q.project_id = ?)) \
         FROM draft_imports r WHERE r.user_id = ? AND r.fingerprint = ?",
    )
    .bind(folder)
    .bind(folder)
    .bind(project)
    .bind(user_id)
    .bind(fingerprint)
    .fetch_optional(conn)
    .await?;
    match row {
        None => Ok(None),
        Some((_, _, false)) => Err(StoreError::Conflict),
        Some((dashboard_id, ids, true)) => Ok(Some(Imported {
            dashboard_id,
            question_ids: json_fields::decode(&ids)?,
        })),
    }
}
