//! A reviewed draft creates its questions, dashboard and placements together.

use serde::Serialize;
use sqlx::{SqliteConnection, SqlitePool};

use super::arrangement::Spot;
use super::dashboards::{self, DashboardInput};
use super::questions::{self, QuestionInput};
use super::tabs::{self, TabError};
use super::widgets::{self, WidgetInput};
use crate::StoreError;
use crate::json_fields;
use crate::models::Dashboard;

pub struct DraftCard {
    pub question: QuestionInput,
    pub tab: Option<String>,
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
    let mut tx = widgets::begin_save(pool).await?;
    let saved = save_in(&mut tx, user_id, fingerprint, dashboard, cards).await?;
    tx.commit().await?;
    Ok(saved)
}

/// Also used when the caller must re-check authorization in the same transaction.
pub async fn save_in(
    tx: &mut SqliteConnection,
    user_id: i64,
    fingerprint: &str,
    dashboard: &DashboardInput,
    cards: &[DraftCard],
) -> Result<Imported, StoreError> {
    let first = cards.first().ok_or(StoreError::InvalidInput)?;
    let folder = first.question.folder_id;
    if cards.len() > MAX_CARDS
        || cards
            .iter()
            .any(|c| c.question.folder_id != folder || c.tab.is_some() != first.tab.is_some())
    {
        return Err(StoreError::InvalidInput);
    }

    if let Some(saved) = previous(tx, user_id, fingerprint, folder, cards).await? {
        return Ok(saved);
    }
    let board: Dashboard = dashboards::insert(&mut *tx, folder, dashboard)
        .await?
        .try_into()?;
    let tabs = create_tabs(tx, board.id, cards).await?;
    let mut ids = Vec::with_capacity(cards.len());
    for (card, tab) in cards.iter().zip(tabs) {
        let id = questions::insert(tx, &card.question).await?;
        let widget = WidgetInput::placing(id, tab, card.position, card.width, card.height);
        widgets::insert(tx, board.id, &widget, Spot::unplaced(card.position)).await?;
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
    Ok(Imported {
        dashboard_id: board.id,
        question_ids: ids,
    })
}

// Tab order follows the first question on each tab, independent of the
// order of the placement records. The receipt keeps the original question order.
async fn create_tabs(
    conn: &mut SqliteConnection,
    dashboard: i64,
    cards: &[DraftCard],
) -> Result<Vec<Option<i64>>, StoreError> {
    let mut names = Vec::new();
    for name in cards.iter().filter_map(|card| card.tab.as_deref()) {
        if !names.contains(&name) {
            names.push(name);
        }
    }
    if names.is_empty() {
        return Ok(vec![None; cards.len()]);
    }
    let ids = tabs::insert_all(conn, dashboard, &names)
        .await
        .map_err(|err| match err {
            TabError::Store(err) => err,
            TabError::Refused(_) => StoreError::InvalidInput,
        })?;
    cards
        .iter()
        .map(|card| {
            names
                .iter()
                .position(|name| Some(*name) == card.tab.as_deref())
                .and_then(|index| ids.get(index).copied())
                .map(Some)
                .ok_or(StoreError::InvalidInput)
        })
        .collect()
}

// An idempotent retry must still match the reviewed folder and each
// question's own database, including when two databases changed places.
async fn previous(
    conn: &mut SqliteConnection,
    user_id: i64,
    fingerprint: &str,
    folder: i64,
    cards: &[DraftCard],
) -> Result<Option<Imported>, StoreError> {
    let projects: Vec<_> = cards.iter().map(|card| card.question.project_id).collect();
    let row: Option<(i64, String, bool)> = sqlx::query_as(
        "SELECT r.dashboard_id, r.question_ids_json, \
         EXISTS(SELECT 1 FROM dashboards WHERE id = r.dashboard_id AND folder_id = ?) \
         AND json_array_length(r.question_ids_json) = ? \
         AND NOT EXISTS (SELECT 1 FROM json_each(r.question_ids_json) ids \
             WHERE NOT EXISTS (SELECT 1 FROM questions q WHERE q.id = ids.value \
                 AND q.folder_id = ? AND q.project_id = json_extract(?, '$[' || ids.key || ']'))) \
         FROM draft_imports r WHERE r.user_id = ? AND r.fingerprint = ?",
    )
    .bind(folder)
    .bind(projects.len() as i64)
    .bind(folder)
    .bind(json_fields::encode(&projects)?)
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
