//! How much of Metabase the import takes. The byte cap on the export alone
//! does not bound memory: the import copies a question's SQL for every card
//! that shows it and a collection's name for everything under it.

use std::collections::HashMap;

use serde_json::Value;

use super::FetchError;

pub(super) const MAX_CARDS: usize = 10_000;
pub(super) const MAX_DASHBOARDS: usize = 2_000;
pub(super) const MAX_COLLECTIONS: usize = 10_000;
pub(super) const MAX_FIELDS: usize = 20_000;
pub(super) const MAX_TABLES: usize = 2_000;
pub(super) const MAX_DATABASES: usize = 200;
pub(super) const MAX_MAILINGS: usize = 5_000;
/// The cards of all dashboards together.
const MAX_DASHCARDS: usize = 20_000;
/// The questions as the dashboards show them, a question counted each time.
const MAX_SHOWN_BYTES: u64 = 64 * 1024 * 1024;
/// mijhar takes 20 folder levels and says so itself; this only stops a chain
/// that would not fit in memory.
const MAX_LEVELS: usize = 50;
const MAX_NAME_CHARS: usize = 255;

pub(super) fn within(count: usize, limit: usize, what: &'static str) -> Result<(), FetchError> {
    if count <= limit {
        return Ok(());
    }
    Err(FetchError::TooMany { what, limit })
}

/// A collection's name and how deep it sits.
pub(super) fn collection(listed: &Value) -> Result<(), FetchError> {
    let text = |key: &str| listed.get(key).and_then(Value::as_str).unwrap_or_default();
    let levels = text("location").split('/').filter(|part| !part.is_empty());
    within(levels.count(), MAX_LEVELS, "levels of collections")?;
    let name = text("name").chars().count();
    within(name, MAX_NAME_CHARS, "characters in a collection name")
}

/// Counts what the dashboards show.
pub(super) struct Shown {
    /// The size of each question of `cards.json`.
    cards: HashMap<i64, u64>,
    dashcards: usize,
    left: u64,
}

impl Shown {
    pub(super) fn new(cards: HashMap<i64, u64>) -> Self {
        Self {
            cards,
            dashcards: 0,
            left: MAX_SHOWN_BYTES,
        }
    }

    pub(super) fn add(&mut self, dashboard: &Value) -> Result<(), FetchError> {
        let name = dashboard.get("name").and_then(Value::as_str);
        let name = name.map_or(0, str::len) as u64;
        let lists = ["dashcards", "ordered_cards"];
        let cards = lists
            .iter()
            .filter_map(|key| dashboard.get(key)?.as_array())
            .flatten();
        for card in cards {
            self.dashcards += 1;
            within(self.dashcards, MAX_DASHCARDS, "cards on dashboards")?;
            let id = card.get("card_id").and_then(Value::as_i64);
            let size = id.and_then(|id| self.cards.get(&id)).copied().unwrap_or(0);
            self.left = self
                .left
                .checked_sub(size + name)
                .ok_or(FetchError::ExportTooLarge)?;
        }
        Ok(())
    }
}
