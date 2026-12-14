//! Card identity is scoped to a tab. Source-only cards are not placed.
//! A local card without a counterpart must keep its saved rectangle.

#[cfg(test)]
mod tests;

use std::collections::{HashMap, HashSet};
use std::mem::discriminant;

use bi_store::models::ChartType;
use bi_store::repos::arrangement::{
    self, Placement,
    snapshot::{Card, Snapshot},
};
use metabase_import::fetch::layouts::{Board, Card as Remote, Kind};
use serde::Serialize;

use super::{
    Status, Tab,
    matching::{label, place},
};

#[derive(Default, Serialize)]
pub(super) struct Coverage {
    matched: usize,
    source_only: Vec<Omitted>,
    local_only: Vec<Omitted>,
}

#[derive(Serialize)]
struct Omitted {
    tab_id: Option<i64>,
    name: Option<String>,
}

impl Omitted {
    fn new(tab_id: Option<i64>, label: Option<&str>) -> Self {
        Self {
            tab_id,
            name: label
                .filter(|s| !s.is_empty())
                .map(|s| s.chars().take(120).collect()),
        }
    }
}

impl Coverage {
    pub(super) fn skip_source(&mut self, tab_id: Option<i64>, name: &str) {
        self.source_only.push(Omitted::new(tab_id, Some(name)));
    }

    pub(super) fn omitted(&self) -> usize {
        self.source_only.len() + self.local_only.len()
    }
}

#[derive(Default)]
struct Group<'a> {
    matched: Vec<(&'a Remote, i64, Kind)>,
    fixed: Vec<&'a Card>,
    stored: HashMap<i64, ChartType>,
}

impl Group<'_> {
    fn layout(self, tab_id: Option<i64>) -> Result<Tab, Status> {
        let mut widgets = place(self.matched)?;
        if !self.fixed.is_empty() {
            for card in self.fixed {
                widgets.push(Placement {
                    id: card.id,
                    col: card.grid_col.ok_or(Status::Cards)?,
                    row: card.grid_row.ok_or(Status::Cards)?,
                    width: card.width,
                    height: card.height,
                });
            }
            arrangement::judge(&widgets, &self.stored).map_err(|_| Status::Collision)?;
            widgets.sort_by_key(|p| (p.row, p.col));
        }
        Ok(Tab { tab_id, widgets })
    }
}

pub(super) type Matched = HashMap<i64, (usize, Kind)>;

pub(super) fn sources(
    board: &Snapshot,
    remote: &Board,
    ids: &HashMap<Option<i64>, Option<i64>>,
    coverage: &mut Coverage,
) -> Result<Matched, Status> {
    let mut matched = HashMap::new();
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
            .then(|| discriminant(&card.chart_type));
        if lookup.insert((key, chart), card).is_some() {
            return Err(Status::Ambiguous);
        }
    }
    for (index, source) in remote.dashcards.iter().enumerate() {
        let tab = *ids.get(&source.dashboard_tab_id).ok_or(Status::Tabs)?;
        let Some(tag) = source.label().filter(|(_, name)| !name.is_empty()) else {
            coverage.source_only.push(Omitted::new(tab, None));
            continue;
        };
        let key = (tab, tag);
        if !seen.contains(&key) {
            coverage.source_only.push(Omitted::new(tab, Some(tag.1)));
            continue;
        }
        let chart = if repeated.contains(&key) {
            Some(discriminant(&source.chart_type().ok_or(Status::Ambiguous)?))
        } else {
            None
        };
        // Never resolve a duplicate by taking whichever source card came first.
        let card = lookup.remove(&(key, chart)).ok_or(Status::Ambiguous)?;
        matched.insert(card.id, (index, tag.0));
    }
    Ok(matched)
}

pub(super) fn arrange(
    board: &Snapshot,
    remote: &[Remote],
    matched: &Matched,
    coverage: &mut Coverage,
) -> Result<Vec<Tab>, Status> {
    coverage.matched = matched.len();
    let mut groups: HashMap<_, Group<'_>> = HashMap::new();
    for card in &board.cards {
        let group = groups.entry(card.tab_id).or_default();
        group.stored.insert(card.id, card.chart_type);
        if let Some(&(index, kind)) = matched.get(&card.id) {
            let source = remote.get(index).ok_or(Status::Cards)?;
            group.matched.push((source, card.id, kind));
        } else {
            group.fixed.push(card);
            coverage
                .local_only
                .push(Omitted::new(card.tab_id, Some(label(card).1)));
        }
    }
    if coverage.matched == 0 {
        return Err(Status::Cards);
    }
    board
        .tabs
        .iter()
        .map(|(id, _)| Some(*id))
        .chain([None])
        .filter_map(|tab| groups.remove(&tab).map(|group| group.layout(tab)))
        .collect()
}
