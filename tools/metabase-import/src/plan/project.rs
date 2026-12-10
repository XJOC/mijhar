//! How many of a dashboard's cards read each database, for the report. No
//! folder depends on it.

use std::cmp::Reverse;

use crate::classify::{NativeCard, Target};
use crate::export::DashCard;

/// How many of a dashboard's moved cards read one database.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ProjectCards {
    pub(crate) slug: String,
    pub(crate) cards: usize,
}

/// The moved cards per database, the one with most first. A tie goes to the
/// lowest Metabase database id, not to the first card or the lowest mijhar
/// id, so the same export reads the same into any mijhar database.
pub(super) fn count(moved: &[(&DashCard, NativeCard<'_>)]) -> Vec<ProjectCards> {
    let mut groups: Vec<Group<'_>> = Vec::new();
    for (_, native) in moved {
        let project_id = native.target.project_id;
        match groups
            .iter_mut()
            .find(|g| g.target.project_id == project_id)
        {
            Some(group) => {
                group.cards += 1;
                group.database = group.database.min(native.database);
            }
            None => groups.push(Group {
                target: native.target,
                cards: 1,
                database: native.database,
            }),
        }
    }
    groups.sort_by_key(|g| (Reverse(g.cards), g.database));
    groups
        .iter()
        .map(|g| ProjectCards {
            slug: g.target.slug.clone(),
            cards: g.cards,
        })
        .collect()
}

struct Group<'a> {
    target: &'a Target,
    cards: usize,
    /// The lowest Metabase database id among the cards.
    database: i64,
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::super::tests::{export, new_folders, sql_card, targets};
    use crate::classify::{Skip, Target, Targets};
    use crate::plan::{Existing, Plan, PlannedDashboard, ProjectCards, plan};

    /// The database each widget reads, as the store will save it.
    fn projects(planned: &PlannedDashboard) -> Vec<Option<i64>> {
        planned.widgets.iter().map(|w| w.project_id).collect()
    }

    fn count(slug: &str, cards: usize) -> ProjectCards {
        ProjectCards {
            slug: slug.to_owned(),
            cards,
        }
    }

    fn mixed(dashcards: serde_json::Value, targets: &Targets) -> Plan {
        let cards = json!([
            sql_card(1, 2, "line"),
            sql_card(2, 2, "bar"),
            sql_card(3, 3, "table"),
            sql_card(4, 9, "pie")
        ]);
        let dashboards = json!([{"id": 1, "name": "Mixed", "dashcards": dashcards}]);
        plan(&export(cards, dashboards), targets, &Existing::default())
    }

    #[test]
    fn a_mixed_dashboard_counts_the_database_with_most_cards_first() {
        let dashcards = json!([
            {"card_id": 3, "row": 0}, {"card_id": 1, "row": 1}, {"card_id": 2, "row": 2}
        ]);
        let out = mixed(dashcards, &targets());
        assert!(out.skipped_dashboards.is_empty());
        let planned = &out.dashboards[0];
        let titles: Vec<_> = planned.widgets.iter().map(|w| w.title.as_str()).collect();
        assert_eq!(titles, ["card 3", "card 1", "card 2"]);
        assert_eq!(projects(planned), [Some(2), Some(1), Some(1)]);
        assert_eq!(planned.projects, [count("shop", 2), count("crm", 1)]);
        // The cards' collection too, for their saved questions.
        assert_eq!(new_folders(&out), ["تحليلاتنا", "Sales"]);
    }

    #[test]
    fn a_tie_counts_the_lowest_metabase_database_first() {
        // The crm card comes first and crm has the lower project id and slug,
        // so only the Metabase database id picks shop.
        let target = |id, slug: &str| Target {
            project_id: id,
            slug: slug.to_owned(),
            db_name: slug.to_owned(),
        };
        let targets = Targets::from([(2, target(2, "shop")), (3, target(1, "crm"))]);
        let dashcards = json!([{"card_id": 3, "row": 0}, {"card_id": 1, "row": 1}]);
        let out = mixed(dashcards, &targets);
        let planned = &out.dashboards[0];
        assert_eq!(projects(planned), [Some(1), Some(2)]);
        assert_eq!(planned.projects, [count("shop", 1), count("crm", 1)]);
    }

    #[test]
    fn two_databases_of_one_project_count_together() {
        let mut targets = targets();
        let shop = targets[&2].clone();
        targets.insert(7, shop);
        let cards = json!([
            sql_card(1, 3, "line"),
            sql_card(2, 3, "line"),
            sql_card(3, 2, "line"),
            sql_card(4, 7, "line"),
            sql_card(5, 7, "line")
        ]);
        let dashcards: Vec<_> = (1..=5)
            .map(|id| json!({"card_id": id, "row": id}))
            .collect();
        let dashboards = json!([{"id": 1, "name": "Mixed", "dashcards": dashcards}]);
        let out = plan(&export(cards, dashboards), &targets, &Existing::default());
        let planned = &out.dashboards[0];
        assert_eq!(planned.projects, [count("shop", 3), count("crm", 2)]);
        assert_eq!(
            projects(planned),
            [Some(2), Some(2), Some(1), Some(1), Some(1)]
        );
    }

    #[test]
    fn a_card_without_a_map_is_left_out_and_the_rest_moves() {
        let dashcards = json!([
            {"card_id": 4, "row": 0}, {"card_id": 3, "row": 1}, {"card_id": 1, "row": 2}
        ]);
        let out = mixed(dashcards, &targets());
        assert!(out.skipped_dashboards.is_empty());
        let titles: Vec<_> = out.dashboards[0]
            .widgets
            .iter()
            .map(|w| w.title.as_str())
            .collect();
        assert_eq!(titles, ["card 3", "card 1"]);
        assert_eq!(projects(&out.dashboards[0]), [Some(2), Some(1)]);
        let skipped: Vec<_> = out
            .skipped_cards
            .iter()
            .filter(|c| c.dashboard.is_some())
            .map(|c| (c.id, c.dashboard.as_deref(), &c.reason))
            .collect();
        assert_eq!(
            skipped,
            [(4, Some("Mixed"), &Skip::UnmappedDatabase(Some(9)))]
        );
    }
}
