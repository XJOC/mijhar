//! Pure conversions from Metabase shapes to mijhar inputs. Nothing here reads
//! files or the database.

use std::collections::HashMap;

use bi_store::json_fields::VisualConfig;
use bi_store::repos::widgets::WidgetInput;

use crate::charts::Chart;
use crate::classify::NativeCard;
use crate::export::{self, Card, DashCard, Dashboard};

/// Metabase lays dashboards on 24 columns (since version 0.46); mijhar on 4.
const METABASE_COLUMNS: i64 = 24;
const MIJHAR_COLUMNS: i64 = 4;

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
        ..Default::default()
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

/// `dashboard_project` is the project the dashboard goes to; a card that
/// reads it keeps `project_id` empty, as the store saves it. The position
/// is set once the dashboard's cards are in order.
pub(crate) fn widget(
    dashcard: &DashCard,
    native: &NativeCard<'_>,
    dashboard_project: i64,
    chart: Chart,
) -> WidgetInput {
    let project = native.target.project_id;
    let builder = native
        .builder
        .as_ref()
        .and_then(|output| output.definition.as_ref().ok());
    WidgetInput {
        builder: builder.cloned(),
        title: native.card.name.clone(),
        chart_type: chart.chart_type,
        sql_query: native.sql.to_string(),
        visual_config: chart.config,
        position: 0,
        width: width(dashcard.size_x),
        height: height(dashcard.size_y),
        project_id: (project != dashboard_project).then_some(project),
        tab_id: None,
        body: None,
        rows_sql: None,
    }
}

#[cfg(test)]
mod tests {
    use std::sync::LazyLock;

    use serde_json::json;

    use bi_store::models::ChartType;

    use super::*;
    use crate::charts;
    use crate::classify::Target;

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

    fn native_for(card: &Card) -> NativeCard<'_> {
        NativeCard {
            card,
            sql: "SELECT 1".into(),
            variables: Vec::new(),
            field_filters: 0,
            field_filter_in_block: false,
            field_filter_aliased: false,
            database: 2,
            target: &SHOP,
            builder: None,
        }
    }

    fn dashboard(value: serde_json::Value) -> Dashboard {
        serde_json::from_value(value).unwrap()
    }

    #[test]
    fn an_unknown_display_becomes_a_table_widget() {
        let funnel = card("sankey", json!({}));
        let input = widget(
            &dashcard(json!({"size_x": 12, "size_y": 9})),
            &native_for(&funnel),
            1,
            charts::chart(&funnel, None),
        );
        assert_eq!(input.chart_type, ChartType::Table);
        assert_eq!((input.width, input.height), (2, 3));
        assert_eq!(input.project_id, None);
    }

    #[test]
    fn a_card_from_another_project_names_it() {
        let input = widget(
            &dashcard(json!({})),
            &native_for(&BLANK),
            2,
            charts::chart(&BLANK, None),
        );
        assert_eq!(input.project_id, Some(1));
    }

    #[test]
    fn a_definition_goes_with_its_card_and_a_card_without_one_has_none() {
        let def: bi_store::builder::BuilderDef = serde_json::from_value(json!({
            "version": 1, "table": "orders", "joins": [], "computed": [], "conditions": [],
            "measures": [{"fn": "count", "as": "count"}], "breakdowns": [], "columns": [],
            "sort": [], "limit": null
        }))
        .unwrap();
        let output = |definition| crate::builder::Output {
            columns: vec!["count".to_owned()],
            breakouts: 0,
            aggregations: 1,
            definition,
        };
        let with = NativeCard {
            builder: Some(output(Ok(def.clone()))),
            ..native_for(&BLANK)
        };
        let without = NativeCard {
            builder: Some(output(Err(crate::mbql::Unfit::Shape("an OR")))),
            ..native_for(&BLANK)
        };
        let make = |native: &NativeCard<'_>| {
            widget(&dashcard(json!({})), native, 1, charts::chart(&BLANK, None)).builder
        };
        assert_eq!(make(&with), Some(def));
        assert_eq!(make(&without), None);
        assert_eq!(make(&native_for(&BLANK)), None);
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
                ..Default::default()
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
                ..Default::default()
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
        let mut cards: Vec<_> = grid.iter().map(|c| (c, native_for(&BLANK))).collect();
        sort_by_grid(&board, &mut cards);
        let order: Vec<_> = cards.iter().map(|(c, _)| c.card_id.unwrap()).collect();
        assert_eq!(order, [4, 3, 2, 1]);
    }
}
