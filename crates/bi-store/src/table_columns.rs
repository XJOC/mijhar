use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TableColumn {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<u16>,
    #[serde(default)]
    pub hidden: bool,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub values: BTreeMap<String, String>,
}

/// A result's columns as a table card shows them, each by its place in a row:
/// in the order of the card's settings, without the hidden ones. The page
/// follows the same rule (`frontend/src/components/tableColumns.ts`).
pub fn shown_columns<'a>(
    settings: &'a [TableColumn],
    names: &[String],
) -> Vec<(usize, Option<&'a TableColumn>)> {
    let setting = |rank: Option<usize>| rank.and_then(|rank| settings.get(rank));
    let visible = |rank| !setting(rank).is_some_and(|column| column.hidden);
    let rank = |name: &String| settings.iter().position(|column| column.name == *name);
    let mut columns: Vec<_> = names.iter().map(rank).enumerate().collect();
    // A changed query can leave only columns that were hidden.
    if columns.iter().any(|(_, rank)| visible(*rank)) {
        columns.retain(|(_, rank)| visible(*rank));
    }
    columns.sort_by_key(|(_, rank)| rank.unwrap_or(usize::MAX));
    columns
        .into_iter()
        .map(|(at, rank)| (at, setting(rank)))
        .collect()
}

fn label_fits(s: &str) -> bool {
    !s.trim().is_empty() && s.chars().count() <= 80
}

pub(crate) fn valid(columns: &[TableColumn]) -> bool {
    if columns.is_empty() {
        return true;
    }
    if columns.len() > 200 || columns.iter().map(|c| c.values.len()).sum::<usize>() > 200 {
        return false;
    }
    let mut seen = HashSet::with_capacity(columns.len());
    columns.iter().all(|c| {
        !c.name.trim().is_empty()
            && c.name.chars().count() <= 256
            && seen.insert(&c.name)
            && c.width.is_none_or(|w| (64..=420).contains(&w))
            && c.label.as_deref().is_none_or(label_fits)
            && c.values
                .iter()
                .all(|(raw, label)| raw.chars().count() <= 500 && label_fits(label))
    }) && serde_json::to_vec(columns).is_ok_and(|json| json.len() <= 65_536)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setting(name: &str, hidden: bool) -> TableColumn {
        TableColumn {
            name: name.to_owned(),
            label: None,
            width: None,
            hidden,
            values: BTreeMap::new(),
        }
    }

    fn shown(settings: &[TableColumn], names: &[&str]) -> Vec<(usize, bool)> {
        let names: Vec<String> = names.iter().map(|name| (*name).to_owned()).collect();
        shown_columns(settings, &names)
            .into_iter()
            .map(|(at, column)| (at, column.is_some()))
            .collect()
    }

    #[test]
    fn the_columns_stand_in_the_order_of_the_card_without_the_hidden_ones() {
        let settings = [
            setting("total", false),
            setting("phone", true),
            setting("id", false),
        ];
        // A column the card knows nothing about comes after those it orders.
        assert_eq!(
            shown(&settings, &["id", "phone", "city", "total"]),
            [(3, true), (0, true), (2, false)]
        );
        assert_eq!(shown(&[], &["id", "phone"]), [(0, false), (1, false)]);
    }

    #[test]
    fn a_result_of_hidden_columns_alone_shows_them() {
        let settings = [setting("b", true), setting("a", true)];
        assert_eq!(shown(&settings, &["a", "b"]), [(1, true), (0, true)]);
    }
}
