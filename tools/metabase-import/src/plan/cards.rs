//! The cards a dashboard writes: its questions and its text cards, placed
//! in grid order and in their tabs, with what changed on the way.

use crate::charts::{self, Change, Ignored};
use crate::classify::NativeCard;
use crate::convert;
use crate::export::{DashCard, Dashboard};
use crate::text_cards::{self, TextSkip};

use super::tabs::{self, Arranged, Placed};

#[derive(Debug, Default)]
pub(super) struct Cards {
    pub(super) arranged: Arranged,
    /// Title and Metabase display of cards that became tables.
    pub(super) retyped: Vec<(String, String)>,
    /// Title and Metabase display of cards that became a `kpi` because
    /// their settings do not pass the `visual_config` check.
    pub(super) downgraded: Vec<(String, String)>,
    /// Title and the setting that was left out.
    pub(super) ignored: Vec<(String, Ignored)>,
    pub(super) text_left_out: Vec<TextSkip>,
    pub(super) headings_as_text: usize,
}

pub(super) fn build(
    dashboard: &Dashboard,
    moved: &[(&DashCard, NativeCard<'_>)],
    dashboard_project: i64,
) -> Cards {
    let mut out = Cards::default();
    let mut placed = Vec::new();
    for (dashcard, native) in moved {
        let card = native.card;
        let chart = charts::chart(card, native.builder.as_ref());
        let shown = |display: &str| (card.name.clone(), display.to_owned());
        match chart.change {
            Some(Change::Table) => out.retyped.push(shown(&card.display)),
            Some(Change::Kpi) => out.downgraded.push(shown(&card.display)),
            None => {}
        }
        out.ignored
            .extend(chart.ignored.iter().map(|kind| (card.name.clone(), *kind)));
        let input = convert::widget(dashcard, native, dashboard_project, chart);
        placed.push(place(dashcard, input));
    }
    for dashcard in dashboard.dashcards.iter().filter(|c| c.card_id.is_none()) {
        match text_cards::card(dashcard) {
            Ok(text) => {
                out.headings_as_text += usize::from(text.heading_as_text);
                placed.push(place(dashcard, text.input));
            }
            Err(skip) => out.text_left_out.push(skip),
        }
    }
    out.arranged = tabs::arrange(dashboard, placed);
    out
}

fn place(dashcard: &DashCard, input: bi_store::repos::widgets::WidgetInput) -> Placed {
    Placed {
        input,
        tab: dashcard.dashboard_tab_id,
        row: dashcard.row,
        col: dashcard.col,
    }
}
