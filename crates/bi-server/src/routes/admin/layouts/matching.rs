use std::collections::{HashMap, HashSet};

use bi_store::models::ChartType;
use bi_store::repos::arrangement::{
    Placement,
    snapshot::{CARD_LIMIT, Card, Snapshot},
};
use bi_store::widget_rules::{COLUMNS, WIDTHS};
use metabase_import::fetch::layouts::{Board, Card as Remote, Kind};

use super::{AppError, Label, Plan, Review, Status, Tab, fingerprint};

pub(super) fn pair(
    local: Vec<(i64, String)>,
    remote: &[(i64, String)],
) -> Vec<(i64, String, Result<i64, Status>)> {
    let mut names = HashMap::new();
    for (id, name) in remote {
        names
            .entry(name.trim())
            .and_modify(|id| *id = None)
            .or_insert(Some(*id));
    }
    let mut used = HashSet::new();
    for (_, title) in &local {
        if !used.insert(title.trim()) {
            names.insert(title.trim(), None);
        }
    }
    let targets: Vec<_> = local
        .iter()
        .map(|(_, name)| match names.get(name.trim()) {
            Some(Some(id)) if !name.trim().is_empty() => Ok(*id),
            Some(_) => Err(Status::Ambiguous),
            None => Err(Status::Missing),
        })
        .collect();
    local
        .into_iter()
        .zip(targets)
        .map(|((id, title), target)| (id, title, target))
        .collect()
}

fn label(card: &Card) -> (Kind, &str) {
    let body = card.body.as_deref().unwrap_or_default().trim();
    match card.chart_type {
        ChartType::Heading => (Kind::Heading, body),
        ChartType::Text => (Kind::Text, body),
        _ => (Kind::Question, card.title.trim()),
    }
}

pub(super) fn review(board: Snapshot, remote: Board) -> Result<Review, AppError> {
    let tabs = match match_tabs(&board, &remote) {
        Ok(tabs) => tabs,
        Err(reason) => return Ok(Review::skipped(board.id, board.title, reason)),
    };
    let stored: HashMap<_, _> = board.cards.iter().map(|card| (card.id, card)).collect();
    let unchanged = tabs.iter().all(|tab| {
        tab.widgets.iter().enumerate().all(|(pos, p)| {
            stored.get(&p.id).is_some_and(|c| {
                c.grid_col == Some(p.col)
                    && c.grid_row == Some(p.row)
                    && c.width == p.width
                    && c.height == p.height
                    && c.position == pos as i64
            })
        })
    });
    if unchanged {
        return Ok(Review::skipped(board.id, board.title, Status::Unchanged));
    }
    let plan = Plan {
        id: board.id,
        fingerprint: fingerprint(&board, &tabs)?,
        tabs,
    };
    let labels = board
        .cards
        .iter()
        .map(|card| Label {
            id: card.id,
            name: label(card).1.chars().take(120).collect(),
            col: card.grid_col,
            row: card.grid_row,
            width: card.width,
            height: card.height,
        })
        .collect();
    Ok(Review {
        id: board.id,
        title: board.title,
        status: Status::Ready,
        plan: Some(plan),
        labels,
        tab_names: board.tabs,
    })
}

fn tab_ids(board: &Snapshot, remote: &Board) -> Result<HashMap<Option<i64>, Option<i64>>, Status> {
    if board.tabs.len() != remote.tabs.len() || board.tabs.len() > CARD_LIMIT {
        return Err(Status::Tabs);
    }
    if board.tabs.is_empty() {
        return Ok(HashMap::from([(None, None)]));
    }
    let mut names: HashMap<_, _> = board
        .tabs
        .iter()
        .map(|(id, name)| (name.trim(), *id))
        .collect();
    if names.len() != board.tabs.len() {
        return Err(Status::Ambiguous);
    }
    let mut ids = HashMap::new();
    for tab in &remote.tabs {
        let local = names.remove(tab.name.trim()).ok_or(Status::Tabs)?;
        if ids.insert(Some(tab.id), Some(local)).is_some() {
            return Err(Status::Ambiguous);
        }
    }
    Ok(ids)
}

fn match_tabs(board: &Snapshot, remote: &Board) -> Result<Vec<Tab>, Status> {
    if board.title.trim() != remote.name.trim() {
        return Err(Status::Missing);
    }
    if board.cards.is_empty() {
        return Err(Status::Empty);
    }
    if board.cards.len() != remote.dashcards.len() || board.cards.len() > CARD_LIMIT {
        return Err(Status::Cards);
    }
    let ids = tab_ids(board, remote)?;
    let mut seen = HashSet::new();
    let mut repeated = HashSet::new();
    for card in &board.cards {
        let key = (card.tab_id, label(card));
        if !seen.insert(key) {
            repeated.insert(key);
        }
    }
    let mut lookup = HashMap::new();
    for card in &board.cards {
        let key = (card.tab_id, label(card));
        let chart = repeated
            .contains(&key)
            .then_some(std::mem::discriminant(&card.chart_type));
        if lookup.insert((key, chart), card.id).is_some() {
            return Err(Status::Ambiguous);
        }
    }
    let mut groups: HashMap<_, Vec<_>> = HashMap::new();
    for source in &remote.dashcards {
        let tab = *ids.get(&source.dashboard_tab_id).ok_or(Status::Tabs)?;
        let label = source.label().ok_or(Status::Unsupported)?;
        if label.1.is_empty() {
            return Err(Status::Cards);
        }
        let key = (tab, label);
        let chart = if repeated.contains(&key) {
            Some(std::mem::discriminant(
                &source.chart_type().ok_or(Status::Ambiguous)?,
            ))
        } else {
            None
        };
        let id = lookup.remove(&(key, chart)).ok_or(Status::Cards)?;
        groups.entry(tab).or_default().push((source, id, label.0));
    }
    let mut tabs = Vec::new();
    for tab_id in board.tabs.iter().map(|(id, _)| Some(*id)).chain([None]) {
        if let Some(cards) = groups.remove(&tab_id) {
            tabs.push(Tab {
                tab_id,
                widgets: place(cards)?,
            });
        }
    }
    if !groups.is_empty() {
        return Err(Status::Tabs);
    }
    Ok(tabs)
}

// A Metabase row is shorter. Keep cards that start together aligned and
// track the next free row in both grids so rounding never covers a card.
fn place(mut cards: Vec<(&Remote, i64, Kind)>) -> Result<Vec<Placement>, Status> {
    cards.sort_by_key(|(card, ..)| (card.row, card.col));
    let mut ends = HashMap::new();
    let mut widgets = Vec::with_capacity(cards.len());
    let mut row = 0;
    for group in cards.chunk_by(|a, b| a.0.row == b.0.row) {
        row += 1;
        let mut edge = 0;
        for &(card, _, kind) in group {
            if !(0..30_000).contains(&card.row)
                || !(1..=30_000).contains(&card.size_y)
                || !WIDTHS.contains(&card.size_x)
                || card.col < edge
                || card.col > COLUMNS - card.size_x
                || (kind == Kind::Heading && card.size_x != COLUMNS)
            {
                return Err(Status::Unsupported);
            }
            edge = card.col + card.size_x;
            for col in card.col..edge {
                let (source_end, end) = ends.get(&col).copied().unwrap_or((0, 1));
                if card.row < source_end {
                    return Err(Status::Unsupported);
                }
                row = row.max(end + (card.row - source_end) / 3);
            }
        }
        if row > 10_000 {
            return Err(Status::Unsupported);
        }
        for &(card, id, kind) in group {
            let height = if kind == Kind::Heading {
                1
            } else {
                card.height()
            };
            for col in card.col..card.col + card.size_x {
                ends.insert(col, (card.row + card.size_y, row + height));
            }
            widgets.push(Placement {
                id,
                col: card.col + 1,
                row,
                width: card.size_x,
                height,
            });
        }
    }
    Ok(widgets)
}
