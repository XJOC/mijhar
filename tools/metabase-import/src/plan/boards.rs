//! Reads each dashboard's questions first, since which of them share one
//! saved question is decided across all dashboards, then plans each
//! dashboard that is written.

use std::collections::{HashMap, HashSet};

use bi_store::repos::dashboards::DashboardInput;

use super::{
    DashboardSkip, Plan, PlannedDashboard, ProjectCards, cards, folder, project, skipped_card,
    skipped_dashboard,
};
use crate::builder;
use crate::classify::{self, NativeCard, Skip, Targets};
use crate::collections::{FolderPath, LeftOut};
use crate::export::{Card, DashCard, Dashboard, Export};
use crate::mailings::{ExportBoard, Key};
use crate::{convert, dashboard_filters, mbql};

/// A dashboard as read: where it goes, and each of its questions that can
/// move.
pub(super) struct ReadBoard<'a> {
    pub(super) dashboard: &'a Dashboard,
    /// `Err`: its collection is not moved, and none of its cards is read.
    pub(super) folder: Result<FolderPath, LeftOut>,
    /// In the order the export lists them until the dashboard is planned.
    pub(super) moved: Vec<(&'a DashCard, NativeCard<'a>)>,
}

pub(super) fn read<'a>(
    export: &'a Export,
    cards: &HashMap<i64, &'a Card>,
    ctx: &mbql::Context<'_>,
    targets: &'a Targets,
    out: &mut Plan,
) -> Vec<ReadBoard<'a>> {
    let dashboards = export.dashboards.iter();
    dashboards
        .map(|dashboard| {
            let folder = folder::place(dashboard, &export.collections, cards);
            let moved = match folder {
                Ok(_) => classified(dashboard, (cards, ctx), targets, out),
                Err(_) => Vec::new(),
            };
            ReadBoard {
                dashboard,
                folder,
                moved,
            }
        })
        .collect()
}

fn classified<'a>(
    dashboard: &'a Dashboard,
    (cards, ctx): (&HashMap<i64, &'a Card>, &mbql::Context<'_>),
    targets: &'a Targets,
    out: &mut Plan,
) -> Vec<(&'a DashCard, NativeCard<'a>)> {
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
    moved
}

/// Plans one dashboard, or says why it is not written.
pub(super) fn plan(
    read: ReadBoard<'_>,
    existing_titles: &HashSet<Key>,
    new_titles: &mut HashSet<Key>,
    out: &mut Plan,
) {
    let ReadBoard {
        dashboard,
        folder,
        mut moved,
    } = read;
    let folder = match folder {
        Ok(folder) => folder,
        Err(why) => {
            let skipped = skipped_dashboard(dashboard, DashboardSkip::LeftOut(why));
            return out.skipped_dashboards.push(skipped);
        }
    };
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
    let held = existing_titles.contains(&key);
    if held || !new_titles.insert(key) {
        let reason = if held {
            DashboardSkip::Exists { folder }
        } else {
            DashboardSkip::Duplicate { folder }
        };
        return out
            .skipped_dashboards
            .push(skipped_dashboard(dashboard, reason));
    }
    for (_, native) in &moved {
        count(native, out);
    }
    let planned = build(dashboard, projects, folder, &moved);
    out.dashboards.push(planned);
}

/// What the report counts about one question that moves.
pub(super) fn count(native: &NativeCard<'_>, out: &mut Plan) {
    out.widgets_with_field_filters += usize::from(native.field_filters > 0);
    out.widgets_with_field_filters_in_block += usize::from(native.field_filter_in_block);
    out.widgets_with_field_filter_alias += usize::from(native.field_filter_aliased);
    let Some(output) = &native.builder else {
        return;
    };
    out.translated += 1;
    match &output.definition {
        Ok(_) => out.with_definition += 1,
        Err(why) => out.without_definition.push(why.clone()),
    }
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
