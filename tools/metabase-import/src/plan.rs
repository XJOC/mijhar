//! Turns an export into what the import will write and what it leaves out.
//! Pure: what already exists in mijhar comes in as `Existing`.

use std::collections::{HashMap, HashSet};

use bi_store::repos::dashboards::{DashboardInput, TabInput};
use bi_store::repos::widgets::WidgetInput;

use crate::builder;
use crate::charts::Ignored;
use crate::classify::{self, NativeCard, Skip, Targets};
use crate::collections::{FolderPath, LeftOut};
use crate::export::{Card, DashCard, Dashboard, Export};
use crate::filter_values::ValueNotes;
use crate::labels::{self, Labels};
use crate::mailings::{ExportBoard, Mailed};
use crate::mbql::{self, Unfit};
use crate::projects::Resolved;
use crate::text_cards::TextSkip;
use crate::{convert, dashboard_filters};

mod cards;
mod folder;
mod project;
mod share;
mod tabs;

pub(crate) use folder::{Folders, PlannedFolder, TreeLimit};
pub(crate) use project::ProjectCards;
pub(crate) use share::Share;
pub(crate) use tabs::TabSkip;

/// Folders and dashboards already in mijhar, keyed by names because a
/// second run must recognise what the first one wrote.
#[derive(Debug, Default)]
pub(crate) struct Existing {
    /// Every folder by its path; the first one where siblings share a name.
    pub(crate) folders: HashMap<FolderPath, i64>,
    /// How many folders mijhar holds, against its limit.
    pub(crate) held: usize,
    /// `(folder path, dashboard title)`.
    pub(crate) titles: HashSet<(FolderPath, String)>,
    /// The names each mapped project already gives its tables and columns.
    pub(crate) labels: labels::Held,
}

#[derive(Debug)]
pub(crate) struct PlannedDashboard {
    pub(crate) metabase_id: i64,
    pub(crate) folder: FolderPath,
    pub(crate) input: DashboardInput,
    /// The cards of a dashboard without tabs.
    pub(crate) widgets: Vec<WidgetInput>,
    /// The tabs of a dashboard with tabs, each with its cards. Empty when
    /// `widgets` holds them.
    pub(crate) tabs: Vec<TabInput>,
    /// Metabase tabs that were not created, with why.
    pub(crate) tabs_skipped: Vec<(String, TabSkip)>,
    /// The moved cards per database, the one with most first. More than one
    /// entry makes a shared dashboard.
    pub(crate) projects: Vec<ProjectCards>,
    /// Card titles whose Metabase display had no match and became a table,
    /// with that display.
    pub(crate) retyped: Vec<(String, String)>,
    /// Card titles that became a `kpi`, with their display.
    pub(crate) downgraded: Vec<(String, String)>,
    /// Settings with no mijhar counterpart that were left out, by card.
    pub(crate) ignored: Vec<(String, Ignored)>,
    /// Cards without a question that were not moved.
    pub(crate) text_left_out: Vec<TextSkip>,
    /// Headings kept as text cards because a heading cannot hold them.
    pub(crate) headings_as_text: usize,
    pub(crate) values: ValueNotes,
    pub(crate) unmapped: Vec<String>,
    pub(crate) conflicts: Vec<String>,
    pub(crate) dropped: Vec<String>,
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum DashboardSkip {
    /// Same title in the same folder.
    Exists { folder: FolderPath },
    /// Its collection is not moved.
    LeftOut(LeftOut),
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
    /// The folder tree, with what of it the import creates.
    pub(crate) folders: Folders,
    pub(crate) widgets_with_field_filters: usize,
    /// Of those, the ones with a Field Filter inside a Metabase block.
    pub(crate) widgets_with_field_filters_in_block: usize,
    /// And the ones whose Field Filter names its column by an alias.
    pub(crate) widgets_with_field_filter_alias: usize,
    /// Cards translated from questions built in the query builder.
    pub(crate) translated: usize,
    /// Slugs of the projects some card moves into, on a dashboard that is
    /// written or one that already exists.
    pub(crate) moved_into: HashSet<String>,
    /// The databases the dashboards read that the import creates or
    /// finds, and the databases it made none for. Set by `main`, because
    /// the plan is made with what it decides.
    pub(crate) projects: Resolved,
    /// Of those, the ones that also carry a builder definition.
    pub(crate) with_definition: usize,
    /// Why each of the rest has none: their SQL is all they carry.
    pub(crate) without_definition: Vec<Unfit>,
    /// The table and column names Metabase's people wrote.
    pub(crate) labels: Labels,
    /// What Metabase had for sharing and clicking that is not moved.
    pub(crate) share: Share,
    /// Each dashboard with a moved question, written by this run or before,
    /// for the alerts and reports that name it.
    pub(crate) boards: Vec<ExportBoard>,
    /// The alerts and reports. Set by `main`, because the plan is made with
    /// what mijhar already holds of them.
    pub(crate) mailed: Mailed,
}

pub(crate) fn plan(export: &Export, targets: &Targets, existing: &Existing) -> Plan {
    let cards: HashMap<i64, &Card> = export.cards.iter().map(|c| (c.id, c)).collect();
    let ctx = mbql::Context::new(&export.catalog, &export.cards);
    let mut out = Plan {
        labels: labels::plan(&export.catalog, targets, &existing.labels),
        ..Plan::default()
    };
    // Titles planned in this run count as existing, so two Metabase
    // dashboards with one title land the same way on every run.
    let mut titles = existing.titles.clone();
    for dashboard in &export.dashboards {
        match folder::place(dashboard, &export.collections, &cards) {
            Ok(folder) => plan_dashboard(
                dashboard,
                folder,
                (&cards, &ctx),
                targets,
                &mut titles,
                &mut out,
            ),
            Err(why) => {
                let skipped = skipped_dashboard(dashboard, DashboardSkip::LeftOut(why));
                out.skipped_dashboards.push(skipped);
            }
        }
    }
    out.folders = folder::tree(&export.collections, &out.boards, &out.dashboards, existing);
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
    out.share = share::plan(export, &cards, &out.dashboards);
    out
}

fn plan_dashboard(
    dashboard: &Dashboard,
    folder: FolderPath,
    (cards, ctx): (&HashMap<i64, &Card>, &mbql::Context<'_>),
    targets: &Targets,
    titles: &mut HashSet<(FolderPath, String)>,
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
        let classified = match classify::classify(card, targets) {
            Err(Skip::GuiQuestion) => builder::classify(card, dashcard, dashboard, ctx, targets),
            other => other,
        };
        match classified {
            Ok(native) => moved.push((dashcard, native)),
            Err(reason) => {
                let skipped = skipped_card(card.id, &card.name, Some(&dashboard.name), reason);
                out.skipped_cards.push(skipped);
            }
        }
    }
    if moved.is_empty() {
        let skipped = skipped_dashboard(dashboard, DashboardSkip::NoCards);
        return out.skipped_dashboards.push(skipped);
    }
    let projects = project::count(&moved);
    out.moved_into
        .extend(projects.iter().map(|p| p.slug.clone()));
    convert::sort_by_grid(dashboard, &mut moved);
    let key = (folder.clone(), dashboard.name.clone());
    let board = ExportBoard::new(dashboard, key.clone(), &moved);
    out.boards.push(board);
    if !titles.insert(key) {
        let reason = DashboardSkip::Exists { folder };
        let skipped = skipped_dashboard(dashboard, reason);
        return out.skipped_dashboards.push(skipped);
    }
    count(&moved, out);
    let planned = build(dashboard, projects, folder, &moved);
    out.dashboards.push(planned);
}

/// What the report counts about the questions of one new dashboard.
fn count(moved: &[(&DashCard, NativeCard<'_>)], out: &mut Plan) {
    for (_, native) in moved {
        let Some(output) = &native.builder else {
            continue;
        };
        out.translated += 1;
        match &output.definition {
            Ok(_) => out.with_definition += 1,
            Err(why) => out.without_definition.push(why.clone()),
        }
    }
    out.widgets_with_field_filters += moved.iter().filter(|(_, n)| n.field_filters > 0).count();
    out.widgets_with_field_filters_in_block += moved
        .iter()
        .filter(|(_, n)| n.field_filter_in_block)
        .count();
    out.widgets_with_field_filter_alias +=
        moved.iter().filter(|(_, n)| n.field_filter_aliased).count();
}

fn build(
    dashboard: &Dashboard,
    projects: Vec<ProjectCards>,
    folder: FolderPath,
    moved: &[(&DashCard, NativeCard<'_>)],
) -> PlannedDashboard {
    let filters = dashboard_filters::filters(dashboard, moved);
    let cards = cards::build(dashboard, moved);
    PlannedDashboard {
        metabase_id: dashboard.id,
        folder,
        input: DashboardInput {
            title: dashboard.name.clone(),
            description: dashboard.description.clone().unwrap_or_default(),
            // The export says nothing about spacing between cards, so a
            // moved dashboard takes mijhar's own default look.
            filters: filters.filters,
        },
        widgets: cards.arranged.widgets,
        tabs: cards.arranged.tabs,
        tabs_skipped: cards.arranged.skipped,
        projects,
        retyped: cards.retyped,
        downgraded: cards.downgraded,
        ignored: cards.ignored,
        text_left_out: cards.text_left_out,
        headings_as_text: cards.headings_as_text,
        values: filters.values,
        unmapped: filters.unmapped,
        conflicts: filters.conflicts,
        dropped: filters.dropped,
    }
}

impl PlannedDashboard {
    /// Every card the dashboard writes, in its order, with or without tabs.
    pub(crate) fn cards(&self) -> impl Iterator<Item = &WidgetInput> {
        let tabbed = self.tabs.iter().flat_map(|tab| &tab.widgets);
        self.widgets.iter().chain(tabbed)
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
    use crate::classify::Target;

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

    /// The folders the plan creates.
    pub(super) fn new_folders(out: &Plan) -> Vec<String> {
        let new = out.folders.planned.iter().filter(|f| !f.exists);
        new.map(|f| f.path.join("/")).collect()
    }

    pub(super) fn export(cards: Value, dashboards: Value) -> Export {
        Export {
            cards: serde_json::from_value(cards).unwrap(),
            dashboards: serde_json::from_value(dashboards).unwrap(),
            collections: Default::default(),
            catalog: crate::mbql::Catalog::default(),
            databases: None,
            mailings: None,
        }
    }

    fn sales(dashcards: Value) -> Value {
        json!([{"id": 1, "name": "Sales", "collection_id": 5, "dashcards": dashcards}])
    }

    #[test]
    fn a_dashboard_keeps_its_grid_order_with_its_text_cards() {
        let cards = json!([sql_card(1, 2, "line"), sql_card(2, 2, "sankey")]);
        let dashcards = json!([
            {"card_id": 2, "row": 2, "col": 0, "size_x": 24},
            {"card_id": null, "card": {}, "row": 0, "col": 0, "size_x": 24,
             "visualization_settings": {"virtual_card": {"display": "heading"}, "text": "Sales"}},
            {"card_id": null, "card": {}, "row": 9, "col": 0,
             "visualization_settings": {"virtual_card": {"display": "iframe"}}},
            {"card_id": 1, "row": 0, "col": 12, "size_x": 12}
        ]);
        let out = plan(
            &export(cards, sales(dashcards)),
            &targets(),
            &Existing::default(),
        );
        let planned = &out.dashboards[0];
        assert_eq!(planned.folder, ["Sales"]);
        let titles: Vec<_> = planned.widgets.iter().map(|w| w.title.as_str()).collect();
        assert_eq!(titles, ["", "card 1", "card 2"]);
        assert_eq!(planned.widgets[0].body.as_deref(), Some("Sales"));
        let layout: Vec<_> = planned
            .widgets
            .iter()
            .map(|w| (w.position, w.width))
            .collect();
        assert_eq!(layout, [(0, 4), (1, 2), (2, 4)]);
        assert_eq!(planned.text_left_out, [TextSkip::Iframe]);
        assert_eq!(
            planned.retyped,
            [("card 2".to_owned(), "sankey".to_owned())]
        );
        assert_eq!(new_folders(&out), ["Sales"]);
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
        let sales_folder = vec!["Sales".to_owned()];
        let existing = Existing {
            folders: HashMap::from([(sales_folder.clone(), 7)]),
            titles: HashSet::from([(sales_folder.clone(), "Sales".to_owned())]),
            ..Existing::default()
        };
        let cards = json!([sql_card(1, 2, "line")]);
        let out = plan(
            &export(cards, sales(json!([{"card_id": 1}]))),
            &targets(),
            &existing,
        );
        assert!(out.dashboards.is_empty() && new_folders(&out).is_empty());
        let expected = DashboardSkip::Exists {
            folder: sales_folder,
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
