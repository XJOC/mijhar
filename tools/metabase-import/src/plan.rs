//! Turns an export into what the import will write and what it leaves out.
//! Pure: what already exists in mijhar comes in as `Existing`.

use std::collections::{HashMap, HashSet};

use bi_store::models::Layout;
use bi_store::repos::dashboards::DashboardInput;
use bi_store::repos::widgets::WidgetInput;

use crate::classify::{self, NativeCard, Skip, Target, Targets};
use crate::export::{Card, DashCard, Dashboard, Export};
use crate::{convert, dashboard_filters};

mod folder;
mod project;

pub(crate) use project::ProjectCards;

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
    /// Each widget's project, in the order of `widgets`; `None` for the
    /// dashboard's own, as the store keeps it.
    // Written by `store.rs` once bi-store's widget carries its project
    // (track multi-project-store); until then only the tests read it.
    #[allow(dead_code)]
    pub(crate) widget_projects: Vec<Option<i64>>,
    /// The moved cards per project, the dashboard's own first. More than
    /// one entry makes a shared dashboard.
    pub(crate) projects: Vec<ProjectCards>,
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
        let folder = folder::name(dashboard, &export.collections, &cards);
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
    let Some((target, projects)) = project::choose(&moved) else {
        let skipped = skipped_dashboard(dashboard, DashboardSkip::NoCards);
        return out.skipped_dashboards.push(skipped);
    };
    let target = target.clone();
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
    let planned = build(dashboard, target, projects, folder, &moved);
    out.dashboards.push(planned);
}

fn build(
    dashboard: &Dashboard,
    target: Target,
    projects: Vec<ProjectCards>,
    folder: String,
    moved: &[(&DashCard, NativeCard<'_>)],
) -> PlannedDashboard {
    let filters = dashboard_filters::filters(dashboard, moved);
    let widgets = moved
        .iter()
        .zip(0..)
        .map(|((dashcard, native), position)| convert::widget(dashcard, native, position))
        .collect();
    let widget_projects = moved
        .iter()
        .map(|(_, native)| native.target.project_id)
        .map(|id| (id != target.project_id).then_some(id))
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
        widget_projects,
        projects,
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

    pub(super) fn targets() -> Targets {
        let target = |id, slug: &str| Target {
            project_id: id,
            slug: slug.to_owned(),
            db_name: slug.to_owned(),
        };
        HashMap::from([(2, target(1, "shop")), (3, target(2, "crm"))])
    }

    pub(super) fn sql_card(id: i64, database: i64, display: &str) -> Value {
        json!({"id": id, "name": format!("card {id}"), "display": display,
               "database_id": database, "collection_id": 5,
               "collection": {"name": "Sales"},
               "dataset_query": {"type": "native", "native": {"query": "SELECT 1"}}})
    }

    pub(super) fn export(cards: Value, dashboards: Value) -> Export {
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
    fn a_dashboard_without_movable_cards_is_skipped() {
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
        // Cards from two projects no longer keep a dashboard out.
        let moved: Vec<_> = out.dashboards.iter().map(|d| d.metabase_id).collect();
        assert_eq!(moved, [1]);
        let reasons: Vec<_> = out.skipped_dashboards.iter().map(|d| &d.reason).collect();
        assert_eq!(reasons, [&DashboardSkip::NoCards]);
        let card_reasons: Vec<_> = out.skipped_cards.iter().map(|c| &c.reason).collect();
        assert_eq!(
            card_reasons,
            [&Skip::UnmappedDatabase(Some(9)), &Skip::MissingCard]
        );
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
