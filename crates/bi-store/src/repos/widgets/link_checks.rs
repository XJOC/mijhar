//! Bind authorization for links and generated cards to the reviewed boards
//! under SQLite's writer lock.

use sqlx::{SqliteConnection, SqlitePool};

use super::{WidgetInput, create_with_revision, read, update_with_revision};
use crate::error::StoreError;
use crate::json_fields::{self, VisualConfig};
use crate::models::{Dashboard, Widget};
use crate::repos::dashboards;
use crate::repos::tabs::TabError;

pub(super) struct Review<'a> {
    source: &'a Dashboard,
    target: Option<&'a Dashboard>,
    saved: Option<&'a Widget>,
}

impl WidgetInput {
    /// Use the exact boards authorized for this input before the write.
    pub async fn create_on(
        &self,
        pool: &SqlitePool,
        source: &Dashboard,
        target: Option<&Dashboard>,
        revision: i64,
    ) -> Result<Widget, TabError> {
        let review = Review {
            source,
            target,
            saved: None,
        };
        create_with_revision(pool, source.id, self, Some(revision), Some(review)).await
    }

    /// Removing a link needs the original card and board, but no target access.
    pub async fn update_on(
        &self,
        pool: &SqlitePool,
        saved: &Widget,
        source: &Dashboard,
        target: Option<&Dashboard>,
        revision: i64,
    ) -> Result<Widget, TabError> {
        let review = Review {
            source,
            target,
            saved: Some(saved),
        };
        update_with_revision(pool, saved.id, self, Some(revision), Some(review)).await
    }
}

fn needs_review(visual: &VisualConfig) -> bool {
    visual.board_link.is_some() || visual.pivot_levels.is_some() || visual.period.is_some()
}

// An ordinary edit can otherwise erase a link or a generated view that
// another writer added after this request read the card.
async fn require_ordinary(conn: &mut SqliteConnection, question: i64) -> Result<(), StoreError> {
    let visual: String =
        sqlx::query_scalar("SELECT visual_config_json FROM questions_all WHERE id = ?")
            .bind(question)
            .fetch_one(conn)
            .await?;
    if needs_review(&json_fields::decode(&visual)?) {
        return Err(StoreError::Conflict);
    }
    Ok(())
}

pub(super) async fn require_current(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
    input: &WidgetInput,
    review: Option<Review<'_>>,
    own: Option<i64>,
) -> Result<(), StoreError> {
    let saved = review.as_ref().and_then(|r| r.saved);
    if !needs_review(&input.visual_config)
        && saved.is_none_or(|card| !needs_review(&card.visual_config))
    {
        if let Some(question) = own {
            require_ordinary(conn, question).await?;
        }
        return Ok(());
    }
    let review = review.ok_or(StoreError::Conflict)?;
    let link = input.visual_config.board_link.as_ref();
    if dashboard_id != review.source.id
        || input.question_id.is_some()
        || link.map(|l| l.dashboard_id) != review.target.map(|board| board.id)
        || review.target.is_some_and(|board| board.id == dashboard_id)
    {
        return Err(StoreError::Conflict);
    }

    // Moving a folder changes the permission revision. Moving or editing
    // a board without protected sources need not, even within the same second.
    for board in [Some(review.source), review.target].into_iter().flatten() {
        match dashboards::get(&mut *conn, board.id).await {
            Ok(current) if current == *board => {}
            Ok(_) | Err(StoreError::NotFound) => return Err(StoreError::Conflict),
            Err(error) => return Err(error),
        }
    }
    if let Some(card) = saved {
        let mut current = read(conn, card.id).await?;
        // Admin reads can omit the builder when authorizing a replacement.
        if card.builder.is_none() {
            current.builder = None;
        }
        if current != *card {
            return Err(StoreError::Conflict);
        }
    }
    Ok(())
}
