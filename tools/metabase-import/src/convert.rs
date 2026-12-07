//! Pure conversions from Metabase shapes to mijhar inputs. Nothing here reads
//! files or the database.

use std::collections::HashMap;

use bi_store::json_fields::{DashboardFilter, VisualConfig};
use bi_store::models::ChartType;
use bi_store::repos::widgets::WidgetInput;

use crate::classify::NativeCard;
use crate::export::{self, Card, DashCard, Dashboard};

/// Metabase lays dashboards on 24 columns (since version 0.46); mijhar on 4.
const METABASE_COLUMNS: i64 = 24;
const MIJHAR_COLUMNS: i64 = 4;

/// The mijhar chart for a Metabase `display`, or `None` when there is no
/// match and the card falls back to a table.
pub(crate) fn chart_type(display: &str) -> Option<ChartType> {
    match display {
        "scalar" | "smartscalar" => Some(ChartType::Kpi),
        "line" => Some(ChartType::Line),
        "bar" => Some(ChartType::Bar),
        "area" => Some(ChartType::Area),
        "pie" => Some(ChartType::Pie),
        "table" => Some(ChartType::Table),
        _ => None,
    }
}

/// Axes from the card's chart settings, where Metabase saved them.
pub(crate) fn visual_config(card: &Card) -> VisualConfig {
    let settings = &card.visualization_settings;
    let dimensions = [&settings.graph_dimensions, &settings.pie_dimension];
    let metrics = [
        &settings.graph_metrics,
        &settings.pie_metric,
        &settings.scalar_field,
    ];
    let x = dimensions
        .iter()
        .find_map(|setting| export::columns(setting.as_ref()).into_iter().next());
    let y = metrics
        .iter()
        .map(|setting| export::columns(setting.as_ref()))
        .find(|columns| !columns.is_empty())
        .unwrap_or_default();
    // Amount columns are chosen in the editor; Metabase's currency settings
    // do not map onto the riyal symbol.
    VisualConfig {
        x,
        y,
        money: Vec::new(),
    }
}

/// Rounds a Metabase card width to the nearest of mijhar's 1 to 4 columns.
pub(crate) fn width(size_x: i64) -> i64 {
    let scaled = size_x.saturating_mul(MIJHAR_COLUMNS);
    let rounded = scaled.saturating_add(METABASE_COLUMNS / 2) / METABASE_COLUMNS;
    rounded.clamp(1, MIJHAR_COLUMNS)
}

/// mijhar's 1 to 3 rows for a Metabase card height. Metabase rows are short:
/// it makes a new number card 3 rows tall, a new line or bar chart 6 and a
/// new table 9. One mijhar row suits a KPI, two a chart and three a long
/// table (DESIGN.md), so each card keeps the role its Metabase height shows:
/// up to 4 rows becomes 1, 5 to 8 becomes 2, and anything taller 3.
pub(crate) fn height(size_y: i64) -> i64 {
    match size_y {
        ..=4 => 1,
        5..=8 => 2,
        _ => 3,
    }
}

/// Sorts cards the way the dashboard shows them: tab by tab, then row by
/// row, then left to right.
pub(crate) fn sort_by_grid(dashboard: &Dashboard, cards: &mut [(&DashCard, NativeCard<'_>)]) {
    let tabs: HashMap<i64, i64> = dashboard.tabs.iter().map(|t| (t.id, t.position)).collect();
    let tab_position = |c: &DashCard| c.dashboard_tab_id.and_then(|id| tabs.get(&id).copied());
    cards.sort_by_key(|(c, _)| (tab_position(c), c.row, c.col));
}

pub(crate) fn widget(dashcard: &DashCard, native: &NativeCard<'_>, position: i64) -> WidgetInput {
    let card = native.card;
    WidgetInput {
        title: card.name.clone(),
        chart_type: chart_type(&card.display).unwrap_or(ChartType::Table),
        sql_query: native.sql.to_owned(),
        visual_config: visual_config(card),
        position,
        width: width(dashcard.size_x),
        height: height(dashcard.size_y),
    }
}

/// A dashboard's filters with what did not carry over cleanly.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct Filters {
    pub(crate) filters: Vec<DashboardFilter>,
    /// Variables no Metabase filter fills. They still become filters,
    /// because a widget whose variable is undefined cannot run at all.
    pub(crate) unmapped: Vec<String>,
    /// Variables that share a name across cards but not a type; the first
    /// card's type wins.
    pub(crate) conflicts: Vec<String>,
    /// Metabase filters linked to no SQL variable of a moved card.
    pub(crate) dropped: Vec<String>,
}

/// One filter per SQL variable name, labelled with the Metabase filter that
/// fills it. Filter values reach a widget by variable name.
pub(crate) fn filters(dashboard: &Dashboard, cards: &[(&DashCard, NativeCard<'_>)]) -> Filters {
    let mut out = Filters::default();
    let mut used_parameters = Vec::new();
    for (dashcard, native) in cards {
        for variable in &native.variables {
            let parameter = dashcard
                .parameter_mappings
                .iter()
                .filter(|m| m.variable() == Some(variable.name.as_str()))
                .find_map(|m| dashboard.parameters.iter().find(|p| p.id == m.parameter_id));
            if let Some(existing) = out.filters.iter().find(|f| f.name == variable.name) {
                if existing.kind != variable.kind && !out.conflicts.contains(&variable.name) {
                    out.conflicts.push(variable.name.clone());
                }
                if let Some(p) = parameter {
                    used_parameters.push(p.id.as_str());
                }
                continue;
            }
            let label = match parameter {
                Some(p) => {
                    used_parameters.push(p.id.as_str());
                    p.name.clone()
                }
                None => {
                    out.unmapped.push(variable.name.clone());
                    variable.label.clone()
                }
            };
            out.filters.push(DashboardFilter {
                name: variable.name.clone(),
                label,
                kind: variable.kind,
                multiple: false,
                allowed_values: Vec::new(),
            });
        }
    }
    out.dropped = dashboard
        .parameters
        .iter()
        .filter(|p| !used_parameters.contains(&p.id.as_str()))
        .map(|p| p.name.clone())
        .collect();
    out
}

#[cfg(test)]
mod tests {
    use std::sync::LazyLock;

    use bi_store::json_fields::FilterKind;
    use serde_json::json;

    use super::*;
    use crate::classify::{CardVariable, Target};

    static SHOP: Target = Target {
        project_id: 1,
        slug: String::new(),
        db_name: String::new(),
    };

    fn card(display: &str, settings: serde_json::Value) -> Card {
        serde_json::from_value(json!({
            "id": 1, "name": "c", "display": display, "visualization_settings": settings
        }))
        .unwrap()
    }

    fn dashcard(value: serde_json::Value) -> DashCard {
        serde_json::from_value(value).unwrap()
    }

    static BLANK: LazyLock<Card> = LazyLock::new(|| card("table", json!({})));

    fn native(variables: &[(&str, FilterKind)]) -> NativeCard<'static> {
        native_for(&BLANK, variables)
    }

    fn native_for<'a>(card: &'a Card, variables: &[(&str, FilterKind)]) -> NativeCard<'a> {
        NativeCard {
            card,
            sql: "SELECT 1",
            variables: variables
                .iter()
                .map(|(name, kind)| CardVariable {
                    name: (*name).to_owned(),
                    kind: *kind,
                    label: format!("{name} label"),
                })
                .collect(),
            target: &SHOP,
        }
    }

    fn dashboard(value: serde_json::Value) -> Dashboard {
        serde_json::from_value(value).unwrap()
    }

    #[test]
    fn every_metabase_display_has_a_chart() {
        let cases = [
            ("scalar", Some(ChartType::Kpi)),
            ("smartscalar", Some(ChartType::Kpi)),
            ("line", Some(ChartType::Line)),
            ("bar", Some(ChartType::Bar)),
            ("area", Some(ChartType::Area)),
            ("pie", Some(ChartType::Pie)),
            ("table", Some(ChartType::Table)),
            ("funnel", None),
            ("row", None),
            ("", None),
        ];
        for (display, expected) in cases {
            assert_eq!(chart_type(display), expected, "{display}");
        }
    }

    #[test]
    fn an_unknown_display_becomes_a_table_widget() {
        let funnel = card("funnel", json!({}));
        let input = widget(
            &dashcard(json!({"size_x": 12, "size_y": 9})),
            &native_for(&funnel, &[]),
            3,
        );
        assert_eq!(input.chart_type, ChartType::Table);
        assert_eq!((input.position, input.width, input.height), (3, 2, 3));
    }

    #[test]
    fn axes_come_from_graph_settings() {
        let line = card(
            "line",
            json!({"graph.dimensions": ["day", "status"], "graph.metrics": ["total", "count"]}),
        );
        let config = visual_config(&line);
        assert_eq!(config.x.as_deref(), Some("day"));
        assert_eq!(config.y, ["total", "count"]);
    }

    #[test]
    fn axes_come_from_pie_and_scalar_settings() {
        let pie = card(
            "pie",
            json!({"pie.dimension": "status", "pie.metric": "total"}),
        );
        assert_eq!(
            visual_config(&pie),
            VisualConfig {
                x: Some("status".to_owned()),
                y: vec!["total".to_owned()],
                money: vec![],
            }
        );
        let kpi = card("scalar", json!({"scalar.field": "revenue"}));
        assert_eq!(visual_config(&kpi).y, ["revenue"]);
        let bare = card("table", json!({}));
        assert_eq!(
            visual_config(&bare),
            VisualConfig {
                x: None,
                y: vec![],
                money: vec![],
            }
        );
    }

    #[test]
    fn width_rounds_to_four_columns() {
        let cases = [
            (0, 1),
            (3, 1),
            (6, 1),
            (8, 1),
            (9, 2),
            (12, 2),
            (15, 3),
            (18, 3),
            (21, 4),
            (24, 4),
            (30, 4),
        ];
        for (size_x, expected) in cases {
            assert_eq!(width(size_x), expected, "size_x {size_x}");
        }
    }

    #[test]
    fn height_splits_metabase_rows_at_four_and_eight() {
        let cases = [
            (0, 1),
            (3, 1),
            (4, 1),
            (5, 2),
            (6, 2),
            (8, 2),
            (9, 3),
            (20, 3),
        ];
        for (size_y, expected) in cases {
            assert_eq!(height(size_y), expected, "size_y {size_y}");
        }
    }

    #[test]
    fn cards_sort_by_tab_then_row_then_column() {
        let board = dashboard(json!({
            "id": 1, "name": "d",
            "tabs": [{"id": 70, "position": 1}, {"id": 80, "position": 0}]
        }));
        let grid = [
            json!({"card_id": 1, "row": 0, "col": 0, "dashboard_tab_id": 70}),
            json!({"card_id": 2, "row": 4, "col": 0, "dashboard_tab_id": 80}),
            json!({"card_id": 3, "row": 0, "col": 12, "dashboard_tab_id": 80}),
            json!({"card_id": 4, "row": 0, "col": 0, "dashboard_tab_id": 80}),
        ]
        .map(dashcard);
        let mut cards: Vec<_> = grid.iter().map(|c| (c, native(&[]))).collect();
        sort_by_grid(&board, &mut cards);
        let order: Vec<_> = cards.iter().map(|(c, _)| c.card_id.unwrap()).collect();
        assert_eq!(order, [4, 3, 2, 1]);
    }

    #[test]
    fn a_mapped_filter_takes_the_metabase_label() {
        let board = dashboard(json!({
            "id": 1, "name": "d",
            "parameters": [{"id": "p1", "name": "Status"}, {"id": "p2", "name": "Unused"}]
        }));
        let mapped = dashcard(json!({"card_id": 1, "parameter_mappings": [
            {"parameter_id": "p1", "target": ["variable", ["template-tag", "status"]]}
        ]}));
        let cards = [(&mapped, native(&[("status", FilterKind::Text)]))];
        let out = filters(&board, &cards);
        assert_eq!(
            out.filters,
            [DashboardFilter {
                name: "status".to_owned(),
                label: "Status".to_owned(),
                kind: FilterKind::Text,
                multiple: false,
                allowed_values: vec![],
            }]
        );
        assert_eq!(out.dropped, ["Unused"]);
        assert!(out.unmapped.is_empty() && out.conflicts.is_empty());
    }

    #[test]
    fn an_unmapped_variable_still_gets_a_filter() {
        let board = dashboard(json!({"id": 1, "name": "d"}));
        let bare = dashcard(json!({"card_id": 1}));
        let cards = [(&bare, native(&[("since", FilterKind::Date)]))];
        let out = filters(&board, &cards);
        assert_eq!(out.filters[0].label, "since label");
        assert_eq!(out.unmapped, ["since"]);
    }

    #[test]
    fn a_shared_variable_becomes_one_filter_and_type_clashes_are_listed() {
        let board =
            dashboard(json!({"id": 1, "name": "d", "parameters": [{"id": "p", "name": "Id"}]}));
        let mapping =
            json!([{"parameter_id": "p", "target": ["variable", ["template-tag", "id"]]}]);
        let first = dashcard(json!({"card_id": 1, "parameter_mappings": mapping}));
        let second = dashcard(json!({"card_id": 2, "parameter_mappings": mapping}));
        let cards = [
            (&first, native(&[("id", FilterKind::Number)])),
            (&second, native(&[("id", FilterKind::Text)])),
        ];
        let out = filters(&board, &cards);
        assert_eq!(out.filters.len(), 1);
        assert_eq!(out.filters[0].kind, FilterKind::Number);
        assert_eq!(out.conflicts, ["id"]);
        assert!(out.dropped.is_empty());
    }
}
