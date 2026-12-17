//! Where cards sit on the board's 24 columns (`021_board_units.sql`). Every
//! `grid_col` and `grid_row` written is decided here, by these rules:
//!
//! * the cards of one tab, or of a dashboard without tabs, are arranged as a
//!   whole or not at all;
//! * an arranged card stays on the columns and covers no other;
//! * a card that comes to an arranged tab takes column 1 in a new row below
//!   everything, and no other card moves for it, nor when one is deleted;
//! * the reading order (`position`) of an arranged card is the store's: by
//!   row, then column.

pub mod snapshot;

use std::collections::{HashMap, HashSet};
use std::ops::RangeInclusive;

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, Sqlite, SqliteConnection, SqlitePool, Transaction};

use crate::error::StoreError;
use crate::models::{ChartType, Place};
use crate::repos::tabs::{self, TabError};
use crate::repos::widgets::{self, WidgetInput};
use crate::widget_rules::{COLUMNS, HEADING_HEIGHT, HEADING_WIDTH, HEIGHTS, WIDTHS};

/// The rows a card may start on; the schema's `CHECK` on `grid_row`.
const ROWS: RangeInclusive<i64> = 1..=10_000;

/// Where one card goes and how big it is, as the arrangement is saved.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Placement {
    pub id: i64,
    pub col: i64,
    pub row: i64,
    pub width: i64,
    pub height: i64,
}

/// Arranges one tab, or a dashboard without tabs (`tab_id` `None`), in one
/// transaction: every card takes its place and size, and the positions count
/// from 0 by row, then column.
///
/// A missing dashboard is `NotFound`. `cards` that are not exactly the tab's
/// cards, each once, are a `Conflict`: they changed since they were read. A
/// tab that breaks the tabs rule, a card that leaves the board or covers
/// another, and a heading that is not full width in one row are `Refused`.
/// Nothing is written on any of them.
pub async fn save(
    pool: &SqlitePool,
    dashboard_id: i64,
    tab_id: Option<i64>,
    cards: &[Placement],
) -> Result<(), TabError> {
    let tx = widgets::begin_save(pool).await?;
    save_in_tx(tx, dashboard_id, tab_id, cards).await
}

pub async fn save_at(
    pool: &SqlitePool,
    dashboard_id: i64,
    tab_id: Option<i64>,
    cards: &[Placement],
    revision: i64,
) -> Result<(), TabError> {
    let tx = tabs::begin_at(pool, revision).await?;
    save_in_tx(tx, dashboard_id, tab_id, cards).await
}

async fn save_in_tx(
    mut tx: Transaction<'static, Sqlite>,
    dashboard_id: i64,
    tab_id: Option<i64>,
    cards: &[Placement],
) -> Result<(), TabError> {
    save_in(&mut tx, dashboard_id, tab_id, cards).await?;
    tx.commit().await?;
    Ok(())
}

/// Keep the same membership, overlap and ordering checks in a batch.
pub async fn save_in(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
    tab_id: Option<i64>,
    cards: &[Placement],
) -> Result<(), TabError> {
    let found: Option<i64> = sqlx::query_scalar("SELECT id FROM dashboards WHERE id = ?")
        .bind(dashboard_id)
        .fetch_optional(&mut *conn)
        .await?;
    found.ok_or(StoreError::NotFound)?;
    tabs::check_card_tab(conn, dashboard_id, tab_id).await?;
    let stored: Vec<(i64, ChartType)> =
        sqlx::query_as("SELECT id, chart_type FROM cards WHERE dashboard_id = ? AND tab_id IS ?")
            .bind(dashboard_id)
            .bind(tab_id)
            .fetch_all(&mut *conn)
            .await?;
    judge(cards, &stored.into_iter().collect())?;
    let mut order = cards.to_vec();
    order.sort_by_key(|card| (card.row, card.col));
    for (position, card) in (0_i64..).zip(order) {
        sqlx::query(
            "UPDATE widgets SET grid_col = ?, grid_row = ?, width = ?, height = ?, position = ?, \
             updated_at = datetime('now') WHERE id = ?",
        )
        .bind(card.col)
        .bind(card.row)
        .bind(card.width)
        .bind(card.height)
        .bind(position)
        .bind(card.id)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

/// Whether `cards` may be saved over the tab's cards, `stored`.
pub fn judge(cards: &[Placement], stored: &HashMap<i64, ChartType>) -> Result<(), TabError> {
    let listed: HashSet<i64> = cards.iter().map(|card| card.id).collect();
    let each_once = cards.len() == stored.len()
        && listed.len() == stored.len()
        && listed.iter().all(|id| stored.contains_key(id));
    if !each_once {
        return Err(StoreError::Conflict.into());
    }
    let mut taken = Cells::default();
    for card in cards {
        let heading = stored.get(&card.id) == Some(&ChartType::Heading);
        if heading && (card.width, card.height) != (HEADING_WIDTH, HEADING_HEIGHT) {
            return Err(TabError::Refused("a heading spans the board in one row"));
        }
        let place = Place {
            col: card.col,
            row: card.row,
        };
        if !taken.take(place, card.width, card.height) {
            return Err(TabError::Refused(
                "a card leaves the board or covers another",
            ));
        }
    }
    Ok(())
}

/// The cells of the grid that cards cover.
#[derive(Default)]
struct Cells(HashSet<(i64, i64)>);

impl Cells {
    /// Covers the cells of one card. False when it leaves the board or one of
    /// its cells is covered already.
    fn take(&mut self, place: Place, width: i64, height: i64) -> bool {
        // The ranges come first, so the sums below cannot overflow.
        let on_board = WIDTHS.contains(&place.col)
            && WIDTHS.contains(&width)
            && place.col + width - 1 <= COLUMNS
            && ROWS.contains(&place.row)
            && HEIGHTS.contains(&height);
        on_board
            && (place.row..place.row + height)
                .all(|row| (place.col..place.col + width).all(|col| self.0.insert((row, col))))
    }
}

/// What a write stores of where a card is.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Spot {
    pub place: Option<Place>,
    pub position: i64,
}

impl Spot {
    pub(crate) fn unplaced(position: i64) -> Self {
        Self {
            place: None,
            position,
        }
    }
}

/// The end of a tab, where the cards that come to it go.
#[derive(Debug)]
pub(crate) struct TabEnd {
    /// The first row below every card, or `None` on a tab that is not arranged.
    row: Option<i64>,
    /// The position after every card.
    pub position: i64,
}

impl TabEnd {
    /// The spot of the next card to come, `height` rows tall. A tab that is
    /// not arranged keeps `position`; an arranged one with no row left is
    /// `Refused`.
    pub(crate) fn arrive(&mut self, height: i64, position: i64) -> Result<Spot, TabError> {
        let Some(row) = self.row else {
            return Ok(Spot::unplaced(position));
        };
        if !ROWS.contains(&row) {
            return Err(TabError::Refused("no row is left below the cards"));
        }
        let spot = Spot {
            place: Some(Place { col: 1, row }),
            position: self.position,
        };
        self.row = Some(row.saturating_add(height));
        self.position = self.position.saturating_add(1);
        Ok(spot)
    }
}

pub(crate) async fn tab_end(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
    tab_id: Option<i64>,
) -> Result<TabEnd, StoreError> {
    let (row, last): (Option<i64>, Option<i64>) = sqlx::query_as(
        "SELECT MAX(grid_row + height), MAX(position) FROM widgets \
         WHERE dashboard_id = ? AND tab_id IS ?",
    )
    .bind(dashboard_id)
    .bind(tab_id)
    .fetch_one(conn)
    .await?;
    Ok(TabEnd {
        row,
        position: last.map_or(0, |last| last.saturating_add(1)),
    })
}

/// A card as it is before an edit.
#[derive(Debug, FromRow)]
pub(crate) struct SavedCard {
    pub dashboard_id: i64,
    tab_id: Option<i64>,
    grid_col: Option<i64>,
    grid_row: Option<i64>,
    position: i64,
    /// The question it shows; `None` for a text or heading card.
    pub question_id: Option<i64>,
    /// Whether that question is saved in a folder, not the card's own.
    pub is_saved: bool,
}

/// A missing card is `NotFound`.
pub(crate) async fn saved_card(
    conn: &mut SqliteConnection,
    id: i64,
) -> Result<SavedCard, StoreError> {
    let saved: Option<SavedCard> = sqlx::query_as(
        "SELECT w.dashboard_id, w.tab_id, w.grid_col, w.grid_row, w.position, w.question_id, \
         q.folder_id IS NOT NULL AS is_saved \
         FROM widgets w LEFT JOIN questions q ON q.id = w.question_id WHERE w.id = ?",
    )
    .bind(id)
    .fetch_optional(conn)
    .await?;
    saved.ok_or(StoreError::NotFound)
}

/// Where an edited card goes. Taken to another tab it arrives at its end.
/// Kept on an arranged one it stays where it is, with its position, if its
/// new size fits there.
pub(crate) async fn edited(
    conn: &mut SqliteConnection,
    id: i64,
    saved: &SavedCard,
    input: &WidgetInput,
) -> Result<Spot, TabError> {
    if input.tab_id != saved.tab_id {
        let mut end = tab_end(conn, saved.dashboard_id, input.tab_id).await?;
        return end.arrive(input.height, input.position);
    }
    let Some((col, row)) = saved.grid_col.zip(saved.grid_row) else {
        return Ok(Spot::unplaced(input.position));
    };
    let others: Vec<(i64, i64, i64, i64)> = sqlx::query_as(
        "SELECT grid_col, grid_row, width, height FROM widgets \
         WHERE dashboard_id = ? AND tab_id IS ? AND id <> ? AND grid_col IS NOT NULL",
    )
    .bind(saved.dashboard_id)
    .bind(saved.tab_id)
    .bind(id)
    .fetch_all(conn)
    .await?;
    let mut taken = Cells::default();
    for (col, row, width, height) in others {
        taken.take(Place { col, row }, width, height);
    }
    let place = Place { col, row };
    if !taken.take(place, input.width, input.height) {
        return Err(TabError::Refused(
            "the new size leaves the board or covers another card",
        ));
    }
    Ok(Spot {
        place: Some(place),
        position: saved.position,
    })
}
