//! A dashboard as alerts and reports see it: its cards and filters, whether
//! this run writes it or an earlier one did. Metabase names a card and a
//! filter by id, mijhar keeps neither, so the converted card is what finds
//! its widget.

use bi_store::json_fields::DashboardFilter;
use bi_store::models::ChartType;
use bi_store::repos::widgets::WidgetInput;

use crate::charts;
use crate::classify::{NativeCard, RangeEnd};
use crate::collections::FolderPath;
use crate::convert;
use crate::dashboard_filters;
use crate::export::{DashCard, Dashboard};
use crate::plan::PlannedDashboard;

/// `(folder path, dashboard title)`, as a second run finds it.
pub(crate) type Key = (FolderPath, String);

/// The Metabase filter that fills one mijhar filter.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Link {
    pub(crate) filter: String,
    pub(crate) parameter: String,
    /// Which end of a period the filter holds, for one of a date range.
    pub(crate) end: Option<RangeEnd>,
}

/// What converting a Metabase dashboard said about it.
#[derive(Debug)]
pub(crate) struct ExportBoard {
    pub(crate) metabase_id: i64,
    pub(crate) key: Key,
    /// Each moved question's Metabase id and the widget made from it.
    pub(crate) cards: Vec<(i64, WidgetInput)>,
    pub(crate) links: Vec<Link>,
}

impl ExportBoard {
    pub(crate) fn new(
        dashboard: &Dashboard,
        key: Key,
        moved: &[(&DashCard, NativeCard<'_>)],
    ) -> Self {
        let cards = moved
            .iter()
            .map(|(dashcard, native)| {
                let chart = charts::chart(native.card, native.builder.as_ref());
                let widget = convert::widget(dashcard, native, chart);
                (native.card.id, widget)
            })
            .collect();
        let range_end = |filter: &str| {
            moved
                .iter()
                .flat_map(|(_, native)| &native.variables)
                .find(|variable| variable.name == filter)
                .and_then(|variable| variable.range_end)
        };
        let links = dashboard_filters::filters(dashboard, moved)
            .links
            .into_iter()
            .map(|(filter, parameter)| Link {
                end: range_end(&filter),
                filter,
                parameter,
            })
            .collect();
        Self {
            metabase_id: dashboard.id,
            key,
            cards,
            links,
        }
    }
}

/// A dashboard as mijhar holds it, or will after this run.
#[derive(Debug, Clone)]
pub(crate) struct Board {
    /// `None` until the run writes it.
    pub(crate) id: Option<i64>,
    pub(crate) filters: Vec<DashboardFilter>,
    /// Its query cards; text and heading cards are left out.
    pub(crate) widgets: Vec<BoardWidget>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct BoardWidget {
    pub(crate) id: Option<i64>,
    pub(crate) title: String,
    pub(crate) sql: String,
    pub(crate) chart: ChartType,
    pub(crate) y: Vec<String>,
}

impl Board {
    pub(super) fn planned(dashboard: &PlannedDashboard) -> Self {
        let widgets = dashboard
            .cards()
            .filter(|widget| !widget.chart_type.is_text())
            .map(|widget| BoardWidget {
                id: None,
                title: widget.title.clone(),
                sql: widget.sql_query.clone(),
                chart: widget.chart_type,
                y: widget.visual_config.y.clone(),
            })
            .collect();
        Self {
            id: None,
            filters: dashboard.input.filters.clone(),
            widgets,
        }
    }

    /// The widget made from `card`: the one with its title and SQL, or else
    /// the only one with its SQL or its title, since an admin may have
    /// edited either since.
    pub(super) fn find(&self, card: &WidgetInput) -> Option<&BoardWidget> {
        let only = |same: &dyn Fn(&BoardWidget) -> bool| {
            let mut found = self.widgets.iter().filter(|widget| same(widget));
            found.next().filter(|_| found.next().is_none())
        };
        self.widgets
            .iter()
            .find(|widget| widget.title == card.title && widget.sql == card.sql_query)
            .or_else(|| only(&|widget| widget.sql == card.sql_query))
            .or_else(|| only(&|widget| widget.title == card.title))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn widget(title: &str, sql: &str) -> BoardWidget {
        BoardWidget {
            id: None,
            title: title.to_owned(),
            sql: sql.to_owned(),
            chart: ChartType::Table,
            y: Vec::new(),
        }
    }

    fn input(title: &str, sql: &str) -> WidgetInput {
        WidgetInput {
            question_id: None,
            tab_id: None,
            title: title.to_owned(),
            chart_type: ChartType::Table,
            sql_query: sql.to_owned(),
            body: None,
            visual_config: Default::default(),
            rows_sql: None,
            position: 0,
            width: 1,
            height: 1,
            project_id: None,
            builder: None,
        }
    }

    #[test]
    fn a_card_is_found_by_title_and_sql_or_by_the_only_one_of_either() {
        let board = Board {
            id: Some(1),
            filters: Vec::new(),
            widgets: vec![
                widget("a", "SELECT 1"),
                widget("b", "SELECT 1"),
                widget("c", "SELECT 3"),
            ],
        };
        let found = |title, sql| board.find(&input(title, sql)).map(|w| w.title.as_str());
        assert_eq!(found("b", "SELECT 1"), Some("b"));
        assert_eq!(found("renamed", "SELECT 3"), Some("c"));
        assert_eq!(found("c", "SELECT 30"), Some("c"));
        assert_eq!(found("renamed", "SELECT 1"), None);
    }
}
