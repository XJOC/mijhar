//! Puts a dashboard's cards in grid order and in their tabs. The rule that
//! a dashboard has no tabs or two or more is the store's (`repos::tabs`);
//! this only decides which tabs the cards leave non-empty.

use std::collections::HashSet;

use bi_store::repos::dashboards::TabInput;
use bi_store::repos::widgets::WidgetInput;

use crate::export::Dashboard;

/// The longest tab name the schema takes, in characters.
const NAME_CHARS: usize = 60;

/// A card to place, with where Metabase had it.
pub(super) struct Placed {
    pub(super) input: WidgetInput,
    pub(super) tab: Option<i64>,
    pub(super) row: i64,
    pub(super) col: i64,
}

/// Why a Metabase tab was not created. Rendered by `report.rs`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TabSkip {
    /// None of its cards moved.
    NoCards,
    /// It was the only tab left, and one tab is no tab.
    OnlyOne,
}

#[derive(Debug, Default)]
pub(super) struct Arranged {
    /// Set when the dashboard has no tabs.
    pub(super) widgets: Vec<WidgetInput>,
    pub(super) tabs: Vec<TabInput>,
    pub(super) skipped: Vec<(String, TabSkip)>,
}

pub(super) fn arrange(dashboard: &Dashboard, mut placed: Vec<Placed>) -> Arranged {
    let mut tabs: Vec<_> = dashboard.tabs.iter().collect();
    tabs.sort_by_key(|tab| (tab.position, tab.id));
    // A card in no known tab goes with the first one.
    let index = |card: &Placed| {
        tabs.iter()
            .position(|tab| Some(tab.id) == card.tab)
            .unwrap_or(0)
    };
    placed.sort_by_key(|card| (index(card), card.row, card.col));
    // Sorted by tab, so each tab's cards are one run.
    let mut groups: Vec<(usize, Vec<WidgetInput>)> = Vec::new();
    for (position, card) in (0_i64..).zip(placed) {
        let at = index(&card);
        let input = WidgetInput {
            position,
            ..card.input
        };
        match groups.last_mut() {
            Some((tab, list)) if *tab == at => list.push(input),
            _ => groups.push((at, vec![input])),
        }
    }
    let used: Vec<usize> = groups.iter().map(|(at, _)| *at).collect();
    let many = groups.len() >= 2;
    let skipped = tabs
        .iter()
        .enumerate()
        .filter_map(|(at, tab)| {
            let reason = match (used.contains(&at), many) {
                (true, true) => return None,
                (true, false) => TabSkip::OnlyOne,
                (false, _) => TabSkip::NoCards,
            };
            Some((tab.name.trim().to_owned(), reason))
        })
        .collect();
    if !many {
        let widgets = groups.into_iter().flat_map(|(_, list)| list).collect();
        return Arranged {
            widgets,
            tabs: Vec::new(),
            skipped,
        };
    }
    let mut taken = HashSet::new();
    let tabs = groups
        .into_iter()
        .map(|(at, widgets)| {
            let raw = tabs.get(at).map_or("", |tab| tab.name.as_str());
            let name = unique_name(raw, at, &taken);
            taken.insert(name.clone());
            TabInput { name, widgets }
        })
        .collect();
    Arranged {
        widgets: Vec::new(),
        tabs,
        skipped,
    }
}

/// The name cut to the schema's length, and numbered when another tab has
/// it already. A tab Metabase left unnamed is called by its number.
fn unique_name(raw: &str, at: usize, taken: &HashSet<String>) -> String {
    let trimmed = raw.trim();
    let base = if trimmed.is_empty() {
        (at + 1).to_string()
    } else {
        cut(trimmed, NAME_CHARS)
    };
    if !taken.contains(&base) {
        return base;
    }
    (2..)
        .map(|n: usize| {
            let suffix = format!(" {n}");
            let room = NAME_CHARS - suffix.chars().count();
            format!("{}{suffix}", cut(&base, room).trim_end())
        })
        .find(|candidate| !taken.contains(candidate))
        .unwrap_or_default()
}

fn cut(text: &str, chars: usize) -> String {
    text.chars().take(chars).collect()
}

#[cfg(test)]
mod tests {
    use bi_store::json_fields::VisualConfig;
    use bi_store::models::ChartType;
    use serde_json::json;

    use super::*;

    fn dashboard(tabs: serde_json::Value) -> Dashboard {
        serde_json::from_value(json!({"id": 1, "name": "d", "tabs": tabs})).unwrap()
    }

    fn card(title: &str, tab: Option<i64>, row: i64, col: i64) -> Placed {
        Placed {
            input: WidgetInput {
                question_id: None,
                builder: None,
                tab_id: None,
                title: title.to_owned(),
                chart_type: ChartType::Table,
                sql_query: "SELECT 1".to_owned(),
                body: None,
                visual_config: VisualConfig::default(),
                position: 0,
                width: 2,
                height: 2,
                project_id: None,
                rows_sql: None,
            },
            tab,
            row,
            col,
        }
    }

    fn titles(list: &[WidgetInput]) -> Vec<(&str, i64)> {
        list.iter()
            .map(|w| (w.title.as_str(), w.position))
            .collect()
    }

    fn three_tabs() -> Dashboard {
        dashboard(json!([
            {"id": 7, "name": "Costs", "position": 1},
            {"id": 9, "name": "Staff", "position": 2},
            {"id": 8, "name": "Sales", "position": 0}
        ]))
    }

    #[test]
    fn three_tabs_keep_their_order_names_and_cards() {
        let placed = vec![
            card("staff", Some(9), 0, 0),
            card("costs b", Some(7), 5, 0),
            card("sales", Some(8), 0, 12),
            card("costs a", Some(7), 0, 0),
        ];
        let out = arrange(&three_tabs(), placed);
        assert!(out.widgets.is_empty() && out.skipped.is_empty());
        let names: Vec<_> = out.tabs.iter().map(|t| t.name.as_str()).collect();
        assert_eq!(names, ["Sales", "Costs", "Staff"]);
        assert_eq!(titles(&out.tabs[0].widgets), [("sales", 0)]);
        assert_eq!(
            titles(&out.tabs[1].widgets),
            [("costs a", 1), ("costs b", 2)]
        );
        assert_eq!(titles(&out.tabs[2].widgets), [("staff", 3)]);
    }

    #[test]
    fn a_dashboard_without_tabs_stays_flat_in_grid_order() {
        let placed = vec![card("b", None, 4, 0), card("a", None, 0, 0)];
        let out = arrange(&dashboard(json!([])), placed);
        assert!(out.tabs.is_empty() && out.skipped.is_empty());
        assert_eq!(titles(&out.widgets), [("a", 0), ("b", 1)]);
    }

    #[test]
    fn one_tab_is_no_tab() {
        let one = dashboard(json!([{"id": 1, "name": "Only", "position": 0}]));
        let out = arrange(&one, vec![card("a", Some(1), 0, 0)]);
        assert!(out.tabs.is_empty());
        assert_eq!(titles(&out.widgets), [("a", 0)]);
        assert_eq!(out.skipped, [("Only".to_owned(), TabSkip::OnlyOne)]);
    }

    #[test]
    fn a_tab_with_no_moved_card_is_not_created() {
        let placed = vec![card("a", Some(8), 0, 0), card("b", Some(9), 0, 0)];
        let out = arrange(&three_tabs(), placed);
        let names: Vec<_> = out.tabs.iter().map(|t| t.name.as_str()).collect();
        assert_eq!(names, ["Sales", "Staff"]);
        assert_eq!(out.skipped, [("Costs".to_owned(), TabSkip::NoCards)]);
    }

    #[test]
    fn a_dashboard_left_with_one_tab_is_flat_and_names_the_rest() {
        let out = arrange(&three_tabs(), vec![card("a", Some(7), 0, 0)]);
        assert!(out.tabs.is_empty());
        assert_eq!(titles(&out.widgets), [("a", 0)]);
        assert_eq!(
            out.skipped,
            [
                ("Sales".to_owned(), TabSkip::NoCards),
                ("Costs".to_owned(), TabSkip::OnlyOne),
                ("Staff".to_owned(), TabSkip::NoCards)
            ]
        );
    }

    #[test]
    fn a_repeated_name_is_numbered_and_a_long_one_is_cut() {
        let long = "ب".repeat(70);
        let board = dashboard(json!([
            {"id": 1, "name": "Same", "position": 0},
            {"id": 2, "name": "Same", "position": 1},
            {"id": 3, "name": "Same 2", "position": 2},
            {"id": 4, "name": long, "position": 3},
            {"id": 5, "name": long, "position": 4},
            {"id": 6, "name": "  ", "position": 5}
        ]));
        let placed = (1..=6).map(|id| card("c", Some(id), 0, 0)).collect();
        let names: Vec<_> = arrange(&board, placed)
            .tabs
            .into_iter()
            .map(|t| t.name)
            .collect();
        let sixty = "ب".repeat(60);
        let fifty_eight = "ب".repeat(58);
        assert_eq!(
            names,
            [
                "Same".to_owned(),
                "Same 2".to_owned(),
                "Same 2 2".to_owned(),
                sixty,
                format!("{fifty_eight} 2"),
                "6".to_owned()
            ]
        );
    }
}
