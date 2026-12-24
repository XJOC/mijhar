//! Which cards a dashboard workbook holds, and running them one after the
//! other into it. Query failures are reported per card. Loss of access
//! cancels the whole workbook.

use bi_store::models::{Tab, User, Widget};

use super::WorkbookAccess;
use super::file::Work;
use super::words::TOO_LARGE;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::routes::widgets::Target;
use crate::state::AppState;

/// A card with a query, in the scope asked for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Card {
    pub id: i64,
    pub title: String,
    /// The tab's name, or none on a dashboard without tabs.
    pub tab: Option<String>,
}

/// How a card ended.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Done {
    Sheet {
        name: String,
        rows: u64,
        truncated: bool,
    },
    Failed {
        code: &'static str,
    },
}

#[derive(Debug)]
pub(super) struct Line {
    pub card: Card,
    pub done: Done,
}

/// The query cards in scope, tab by tab and by position within each, and
/// how many text and heading cards in scope were passed over.
pub(super) struct Selection {
    pub cards: Vec<Card>,
    pub left_out: usize,
}

/// `tab_id` names one tab of the dashboard, or none for every tab; any other
/// id is the caller's mistake, and so is a scope without a query card.
pub(super) fn select(
    tabs: &[Tab],
    widgets: Vec<Widget>,
    tab_id: Option<i64>,
) -> Result<Selection, AppError> {
    if tab_id.is_some_and(|id| !tabs.iter().any(|tab| tab.id == id)) {
        return Err(AppError::InvalidInput);
    }
    let tab_of = |widget: &Widget| tabs.iter().find(|tab| Some(tab.id) == widget.tab_id);
    let mut in_scope: Vec<(i64, Widget)> = widgets
        .into_iter()
        .filter(|widget| tab_id.is_none() || widget.tab_id == tab_id)
        .map(|widget| (tab_of(&widget).map_or(-1, |tab| tab.position), widget))
        .collect();
    // Stable: widgets arrive by position, and keep it within a tab.
    in_scope.sort_by_key(|(position, _)| *position);
    let (text, query): (Vec<_>, Vec<_>) = in_scope
        .into_iter()
        .partition(|(_, widget)| widget.chart_type.is_text());
    if query.is_empty() {
        return Err(AppError::InvalidInput);
    }
    let cards = query
        .into_iter()
        .map(|(_, widget)| Card {
            id: widget.id,
            tab: tab_of(&widget).map(|tab| tab.name.clone()),
            title: widget.title,
        })
        .collect();
    Ok(Selection {
        cards,
        left_out: text.len(),
    })
}

/// Runs `cards` in order into `work`, each under its database's limits and
/// timeout, through the same permission check and template and guard and
/// log row as a run. No cache: an export is a fresh read.
pub(super) async fn run(
    state: &AppState,
    browser: &BrowserAccess,
    access: &WorkbookAccess,
    values: &FilterValues,
    cards: Vec<Card>,
    work: &mut Work,
) -> Result<Vec<Line>, AppError> {
    let user = &browser.user;
    let mut room = state.exports.room;
    let mut lines = Vec::with_capacity(cards.len());
    for card in cards {
        let result = match access.target(state, card.id).await {
            Ok(mut target) => {
                target.require_sql()?;
                // A changed pair or expired proof invalidates the whole workbook,
                // even if an earlier sheet already succeeded.
                if target.linked != access.linked {
                    return Err(AppError::Conflict);
                }
                target.check_filters(state, browser, values).await?;
                let sheet = one(state, user, &mut target, values, &card, work, &mut room).await;
                target.check_filters(state, browser, values).await?;
                sheet
            }
            Err(error) => {
                // A missing list source must not become a per-sheet failure.
                access.check_filters(state, browser, values).await?;
                Err(error)
            }
        };
        let done = match result {
            Ok(done) => done,
            Err(AppError::Forbidden) => return Err(AppError::Forbidden),
            Err(error) => Done::Failed { code: error.code() },
        };
        lines.push(Line { card, done });
    }
    Ok(lines)
}

async fn one(
    state: &AppState,
    user: &User,
    target: &mut Target,
    values: &FilterValues,
    card: &Card,
    work: &mut Work,
    room: &mut usize,
) -> Result<Done, AppError> {
    if *room == 0 {
        return Ok(Done::Failed { code: TOO_LARGE });
    }
    // A card may use what is left of the workbook's room, and no more than
    // its project allows a CSV.
    let limited_by_room = *room < target.source.limits.max_bytes;
    target.source.limits.max_bytes = target.source.limits.max_bytes.min(*room);
    let mut sheet = work.book.sheet(&card.title)?;
    let output = target
        .execute_sheet(state, user, values, &mut sheet)
        .await?;
    // A card cut by the room has used it all; the cards after it are left out.
    *room = if limited_by_room && sheet.is_full() {
        0
    } else {
        room.saturating_sub(sheet.bytes())
    };
    let name = sheet.name().to_owned();
    work.book.add(sheet);
    Ok(Done::Sheet {
        name,
        rows: output.rows,
        truncated: output.truncated,
    })
}
