//! Turns an export into what the import will write and what it leaves out.
//! Pure: what already exists in mijhar comes in as `Existing`.

use std::collections::{HashMap, HashSet};

use bi_store::models::Layout;
use bi_store::repos::dashboards::DashboardInput;
use bi_store::repos::widgets::WidgetInput;

use crate::classify::{self, NativeCard, Skip, Target, Targets};
use crate::export::{Card, DashCard, Dashboard, Export};
use crate::{convert, dashboard_filters};

/// Folders and dashboards already in mijhar, keyed by names because a
/// second run must recognise what the first one wrote.
#[derive(Debug, Default)]
pub(crate) struct Existing {
    /// `(project id, folder name)` to the first folder with that name.
    pub(crate) folders: HashMap<(i64, String), i64>,
    /// `(project id, folder name, dashboard title)`.
    pub(crate) titles: HashSet<(i64, String, String)>,
}

#[derive(Debug)]
pub(crate) struct PlannedDashboard {
    pub(crate) metabase_id: i64,
    pub(crate) target: Target,
    pub(crate) folder: String,
    pub(crate) input: DashboardInput,
    pub(crate) widgets: Vec<WidgetInput>,
    /// Card titles whose Metabase display had no match and became a table,
    /// with that display.
    pub(crate) retyped: Vec<(String, String)>,
    /// Text, heading and link cards: they hold no question and have no
    /// mijhar counterpart, so they are counted and left out.
    pub(crate) text_cards: usize,
    pub(crate) unmapped: Vec<String>,
    pub(crate) conflicts: Vec<String>,
    pub(crate) dropped: Vec<String>,
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum DashboardSkip {
    /// Same title in the same folder of the same project.
    Exists { slug: String, folder: String },
    /// None of its cards can move.
    NoCards,
    /// Its cards map to more than one project; holds their slugs.
    SeveralProjects(Vec<String>),
}

#[derive(Debug)]
pub(crate) struct SkippedDashboard {
    pub(crate) id: i64,
    pub(crate) title: String,
    pub(crate) reason: DashboardSkip,
}

#[derive(Debug)]
pub(crate) struct SkippedCard {
    pub(crate) id: i64,
    pub(crate) name: String,
    /// The dashboard it was on; `None` for a card on no dashboard.
    pub(crate) dashboard: Option<String>,
    pub(crate) reason: Skip,
}

#[derive(Debug, Default)]
pub(crate) struct Plan {
    pub(crate) dashboards: Vec<PlannedDashboard>,
    pub(crate) skipped_dashboards: Vec<SkippedDashboard>,
    pub(crate) skipped_cards: Vec<SkippedCard>,
    /// `(project slug, folder name)` of folders the import creates.
    pub(crate) new_folders: Vec<(String, String)>,
    pub(crate) widgets_with_field_filters: usize,
    /// Of those, the ones with a Field Filter inside a Metabase block.
    pub(crate) widgets_with_field_filters_in_block: usize,
    /// And the ones whose Field Filter names its column by an alias.
    pub(crate) widgets_with_field_filter_alias: usize,
}

pub(crate) fn plan(export: &Export, targets: &Targets, existing: &Existing) -> Plan {
    let cards: HashMap<i64, &Card> = export.cards.iter().map(|c| (c.id, c)).collect();
    let mut out = Plan::default();
    // Titles planned in this run count as existing, so two Metabase
    // dashboards with one title land the same way on every run.
    let mut titles = existing.titles.clone();
    for dashboard in &export.dashboards {
        let folder = folder_name(dashboard, &export.collections, &cards);
        plan_dashboard(dashboard, folder, &cards, targets, &mut titles, &mut out);
    }
    for planned in &out.dashboards {
        let key = (planned.target.project_id, planned.folder.clone());
        let new = (planned.target.slug.clone(), planned.folder.clone());
        if !existing.folders.contains_key(&key) && !out.new_folders.contains(&new) {
            out.new_folders.push(new);
        }
    }
    let on_dashboards: HashSet<i64> = export
        .dashboards
        .iter()
        .flat_map(|d| d.dashcards.iter().filter_map(|c| c.card_id))
        .collect();
    out.skipped_cards.extend(
        export
            .cards
            .iter()
            .filter(|c| !on_dashboards.contains(&c.id))
            .map(|c| skipped_card(c.id, &c.name, None, Skip::NoDashboard)),
    );
    out
}

fn plan_dashboard(
    dashboard: &Dashboard,
    folder: String,
    cards: &HashMap<i64, &Card>,
    targets: &Targets,
    titles: &mut HashSet<(i64, String, String)>,
    out: &mut Plan,
) {
    let mut moved = Vec::new();
    for dashcard in &dashboard.dashcards {
        // Text and heading cards have no card id and nothing to move.
        let Some(card_id) = dashcard.card_id else {
            continue;
        };
        let Some(card) = cards.get(&card_id).copied().or(dashcard.card.as_ref()) else {
            let missing = skipped_card(card_id, "", Some(&dashboard.name), Skip::MissingCard);
            out.skipped_cards.push(missing);
            continue;
        };
        match classify::classify(card, targets) {
            Ok(native) => moved.push((dashcard, native)),
            Err(reason) => {
                let skipped = skipped_card(card.id, &card.name, Some(&dashboard.name), reason);
                out.skipped_cards.push(skipped);
            }
        }
    }
    let target = match single_target(&moved) {
        Ok(target) => target.clone(),
        Err(reason) => {
            let skipped = skipped_dashboard(dashboard, reason);
            return out.skipped_dashboards.push(skipped);
        }
    };
    let key = (target.project_id, folder.clone(), dashboard.name.clone());
    if !titles.insert(key) {
        let reason = DashboardSkip::Exists {
            slug: target.slug,
            folder,
        };
        let skipped = skipped_dashboard(dashboard, reason);
        return out.skipped_dashboards.push(skipped);
    }
    convert::sort_by_grid(dashboard, &mut moved);
    out.widgets_with_field_filters += moved.iter().filter(|(_, n)| n.field_filters > 0).count();
    out.widgets_with_field_filters_in_block += moved
        .iter()
        .filter(|(_, n)| n.field_filter_in_block)
        .count();
    out.widgets_with_field_filter_alias +=
        moved.iter().filter(|(_, n)| n.field_filter_aliased).count();
    out.dashboards
        .push(build(dashboard, target, folder, &moved));
}

fn single_target<'a>(moved: &[(&DashCard, NativeCard<'a>)]) -> Result<&'a Target, DashboardSkip> {
    let mut slugs: Vec<String> = moved.iter().map(|(_, n)| n.target.slug.clone()).collect();
    slugs.sort();
    slugs.dedup();
    match (moved.first(), slugs.len()) {
        (None, _) => Err(DashboardSkip::NoCards),
        (Some((_, native)), 1) => Ok(native.target),
        _ => Err(DashboardSkip::SeveralProjects(slugs)),
    }
}

fn build(
    dashboard: &Dashboard,
    target: Target,
    folder: String,
    moved: &[(&DashCard, NativeCard<'_>)],
) -> PlannedDashboard {
    let filters = dashboard_filters::filters(dashboard, moved);
    let widgets = moved
        .iter()
        .zip(0..)
        .map(|((dashcard, native), position)| convert::widget(dashcard, native, position))
        .collect();
    let retyped = moved
        .iter()
        .map(|(_, native)| native.card)
        .filter(|card| convert::chart_type(&card.display).is_none())
        .map(|card| (card.name.clone(), card.display.clone()))
        .collect();
    PlannedDashboard {
        metabase_id: dashboard.id,
        target,
        folder,
        input: DashboardInput {
            title: dashboard.name.clone(),
            description: dashboard.description.clone().unwrap_or_default(),
            // The export says nothing about spacing between cards, so a
            // moved dashboard takes mijhar's own default look.
            layout: Layout::Seamed,
            filters: filters.filters,
        },
        widgets,
        retyped,
        text_cards: dashboard
            .dashcards
            .iter()
            .filter(|c| c.card_id.is_none())
            .count(),
        unmapped: filters.unmapped,
        conflicts: filters.conflicts,
        dropped: filters.dropped,
    }
}

/// The name from `collections.json` first. Older exports lack that file, so
/// the name then comes from the dashboard, or from any card in the same
/// collection.
fn folder_name(
    dashboard: &Dashboard,
    collections: &HashMap<i64, String>,
    cards: &HashMap<i64, &Card>,
) -> String {
    let Some(id) = dashboard.collection_id else {
        return "Metabase".to_owned();
    };
    if let Some(name) = collections.get(&id) {
        return name.clone();
    }
    dashboard
        .collection
        .as_ref()
        .or_else(|| {
            cards
                .values()
                .filter(|c| c.collection_id == Some(id))
                .find_map(|c| c.collection.as_ref())
        })
        .map_or_else(|| format!("Metabase {id}"), |c| c.name.clone())
}

fn skipped_card(id: i64, name: &str, dashboard: Option<&str>, reason: Skip) -> SkippedCard {
    SkippedCard {
        id,
        name: name.to_owned(),
        dashboard: dashboard.map(str::to_owned),
        reason,
    }
}

fn skipped_dashboard(dashboard: &Dashboard, reason: DashboardSkip) -> SkippedDashboard {
    SkippedDashboard {
        id: dashboard.id,
        title: dashboard.name.clone(),
        reason,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::*;

    fn targets() -> Targets {
        let target = |id, slug: &str| Target {
            project_id: id,
            slug: slug.to_owned(),
            db_name: slug.to_owned(),
        };
        HashMap::from([(2, target(1, "shop")), (3, target(2, "crm"))])
    }

    fn sql_card(id: i64, database: i64, display: &str) -> Value {
        json!({"id": id, "name": format!("card {id}"), "display": display,
               "database_id": database, "collection_id": 5,
               "collection": {"name": "Sales"},
               "dataset_query": {"type": "native", "native": {"query": "SELECT 1"}}})
    }

    fn export(cards: Value, dashboards: Value) -> Export {
        Export {
            cards: serde_json::from_value(cards).unwrap(),
            dashboards: serde_json::from_value(dashboards).unwrap(),
            collections: HashMap::new(),
        }
    }

    fn sales(dashcards: Value) -> Value {
        json!([{"id": 1, "name": "Sales", "collection_id": 5, "dashcards": dashcards}])
    }

    #[test]
    fn a_dashboard_keeps_its_grid_order_and_skips_text_cards() {
        let cards = json!([sql_card(1, 2, "line"), sql_card(2, 2, "funnel")]);
        let dashcards = json!([
            {"card_id": 2, "row": 2, "col": 0, "size_x": 24},
            {"card_id": null, "card": {}, "row": 0, "col": 0, "size_x": 24},
            {"card_id": 1, "row": 0, "col": 12, "size_x": 12}
        ]);
        let out = plan(
            &export(cards, sales(dashcards)),
            &targets(),
            &Existing::default(),
        );
        let planned = &out.dashboards[0];
        assert_eq!(planned.folder, "Sales");
        let titles: Vec<_> = planned.widgets.iter().map(|w| w.title.as_str()).collect();
        assert_eq!(titles, ["card 1", "card 2"]);
        let layout: Vec<_> = planned
            .widgets
            .iter()
            .map(|w| (w.position, w.width))
            .collect();
        assert_eq!(layout, [(0, 2), (1, 4)]);
        assert_eq!(planned.text_cards, 1);
        assert_eq!(
            planned.retyped,
            [("card 2".to_owned(), "funnel".to_owned())]
        );
        assert_eq!(out.new_folders, [("shop".to_owned(), "Sales".to_owned())]);
        assert!(out.skipped_cards.is_empty());
    }

    #[test]
    fn a_card_on_no_dashboard_is_listed() {
        let cards = json!([sql_card(1, 2, "line"), sql_card(9, 2, "table")]);
        let out = plan(
            &export(cards, sales(json!([{"card_id": 1}]))),
            &targets(),
            &Existing::default(),
        );
        assert_eq!(out.skipped_cards.len(), 1);
        assert_eq!(out.skipped_cards[0].id, 9);
        assert_eq!(out.skipped_cards[0].reason, Skip::NoDashboard);
    }

    #[test]
    fn an_existing_dashboard_is_skipped() {
        let existing = Existing {
            folders: HashMap::from([((1, "Sales".to_owned()), 7)]),
            titles: HashSet::from([(1, "Sales".to_owned(), "Sales".to_owned())]),
        };
        let cards = json!([sql_card(1, 2, "line")]);
        let out = plan(
            &export(cards, sales(json!([{"card_id": 1}]))),
            &targets(),
            &existing,
        );
        assert!(out.dashboards.is_empty() && out.new_folders.is_empty());
        let expected = DashboardSkip::Exists {
            slug: "shop".to_owned(),
            folder: "Sales".to_owned(),
        };
        assert_eq!(out.skipped_dashboards[0].reason, expected);
    }

    #[test]
    fn dashboards_without_movable_cards_or_with_two_projects_are_skipped() {
        let cards = json!([
            sql_card(1, 2, "line"),
            sql_card(2, 3, "line"),
            sql_card(3, 9, "line")
        ]);
        let dashboards = json!([
            {"id": 1, "name": "Mixed", "dashcards": [{"card_id": 1}, {"card_id": 2}]},
            {"id": 2, "name": "Unmapped", "dashcards": [{"card_id": 3}, {"card_id": 44}]}
        ]);
        let out = plan(&export(cards, dashboards), &targets(), &Existing::default());
        let reasons: Vec<_> = out.skipped_dashboards.iter().map(|d| &d.reason).collect();
        let several = DashboardSkip::SeveralProjects(vec!["crm".to_owned(), "shop".to_owned()]);
        assert_eq!(reasons, [&several, &DashboardSkip::NoCards]);
        let card_reasons: Vec<_> = out.skipped_cards.iter().map(|c| &c.reason).collect();
        assert_eq!(
            card_reasons,
            [&Skip::UnmappedDatabase(Some(9)), &Skip::MissingCard]
        );
    }

    #[test]
    fn folder_names_fall_back_without_a_collection_name() {
        let cards = json!([sql_card(1, 2, "line")]);
        let dashboards = json!([
            {"id": 1, "name": "Root", "dashcards": [{"card_id": 1}]},
            {"id": 2, "name": "Unnamed", "collection_id": 8, "dashcards": [{"card_id": 1}]}
        ]);
        let out = plan(&export(cards, dashboards), &targets(), &Existing::default());
        let folders: Vec<_> = out.dashboards.iter().map(|d| d.folder.as_str()).collect();
        assert_eq!(folders, ["Metabase", "Metabase 8"]);
    }

    #[test]
    fn the_collection_list_names_folders_first() {
        let cards = json!([sql_card(1, 2, "line")]);
        let dashboards = json!([
            {"id": 1, "name": "Listed", "collection_id": 5, "dashcards": [{"card_id": 1}]},
            {"id": 2, "name": "Unlisted", "collection_id": 5, "dashcards": [{"card_id": 1}],
             "collection": {"name": "From the dashboard"}},
            {"id": 3, "name": "Root", "dashcards": [{"card_id": 1}]}
        ]);
        let mut export = export(cards, dashboards);
        export.collections = HashMap::from([(5, "Sales team".to_owned())]);
        let out = plan(&export, &targets(), &Existing::default());
        let folders: Vec<_> = out.dashboards.iter().map(|d| d.folder.as_str()).collect();
        assert_eq!(folders, ["Sales team", "Sales team", "Metabase"]);

        // A collection missing from the list falls back to the older way.
        export.collections = HashMap::from([(9, "Other".to_owned())]);
        let out = plan(&export, &targets(), &Existing::default());
        let folders: Vec<_> = out.dashboards.iter().map(|d| d.folder.as_str()).collect();
        assert_eq!(folders, ["Sales", "From the dashboard", "Metabase"]);
    }

    #[test]
    fn the_same_title_twice_in_one_folder_moves_once() {
        let cards = json!([sql_card(1, 2, "line")]);
        let dashboards = json!([
            {"id": 1, "name": "Twin", "dashcards": [{"card_id": 1}]},
            {"id": 2, "name": "Twin", "dashcards": [{"card_id": 1}]}
        ]);
        let out = plan(&export(cards, dashboards), &targets(), &Existing::default());
        assert_eq!(out.dashboards.len(), 1);
        assert_eq!(out.skipped_dashboards[0].id, 2);
    }
}
