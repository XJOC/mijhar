use bi_store::json_fields::PivotTotals;
use bi_store::models::ChartType;
use serde_json::{Value, json};

use crate::builder::Output;
use crate::charts::{Change, Chart, Ignored, chart};
use crate::export::Card;
use crate::mbql::Unfit;

fn card(display: &str, settings: Value) -> Card {
    serde_json::from_value(json!({
        "id": 10, "name": "example", "display": display, "visualization_settings": settings
    }))
    .unwrap()
}

fn of(display: &str, settings: Value) -> Chart {
    chart(&card(display, settings), None)
}

fn table(result: Chart) {
    assert_eq!(result.chart_type, ChartType::Table);
    assert_eq!(result.change, Some(Change::Table));
    assert!(result.config.col_col.is_none());
    assert!(result.config.target.is_none());
    assert!(result.config.end_total.is_none());
    assert!(result.config.totals.is_none());
}

#[test]
fn split_controls_the_pivot_order_and_totals() {
    let settings = json!({
        "pivot_table.column_split": {"rows": ["district"], "columns": ["year"], "values": ["sum"]},
        "pivot_table.show_row_totals": false,
        "pivot_table.show_column_totals": true,
        "pivot_table.collapsed_rows": [["secret"]]
    });
    let pivot = of("pivot", settings);
    assert_eq!(pivot.chart_type, ChartType::Pivot);
    assert_eq!(pivot.change, None);
    assert_eq!(pivot.config.x.as_deref(), Some("district"));
    assert_eq!(pivot.config.col_col.as_deref(), Some("year"));
    assert_eq!(pivot.config.y, ["sum"]);
    assert_eq!(
        pivot.config.totals,
        Some(PivotTotals {
            rows: false,
            cols: true
        })
    );
    assert_eq!(pivot.ignored, [Ignored::ChartOptions]);
}

#[test]
fn sankey_preserves_the_direction_and_rejects_a_shared_axis() {
    let mut settings =
        json!({"sankey.source": "from", "sankey.target": "to", "sankey.value": "amount"});
    let flow = of("sankey", settings.clone());
    assert_eq!(flow.chart_type, ChartType::Sankey);
    assert_eq!(flow.config.x.as_deref(), Some("from"));
    assert_eq!(flow.config.target.as_deref(), Some("to"));
    assert_eq!(flow.config.y, ["amount"]);
    assert!(flow.ignored.is_empty());
    for bad in [
        json!("from"),
        json!("amount"),
        json!(" "),
        json!(["to", null]),
        Value::Null,
    ] {
        settings["sankey.target"] = bad;
        table(of("sankey", settings.clone()));
    }
}

#[test]
fn waterfall_never_takes_the_first_of_several_dimensions_or_measures() {
    let mut settings = json!({"graph.dimensions": ["step"], "graph.metrics": "amount",
        "waterfall.show_total": false, "waterfall.positive_color": "#000"});
    let waterfall = of("waterfall", settings.clone());
    assert_eq!(waterfall.chart_type, ChartType::Waterfall);
    assert_eq!(waterfall.config.x.as_deref(), Some("step"));
    assert_eq!(waterfall.config.y, ["amount"]);
    assert_eq!(waterfall.config.end_total, Some(false));
    assert_eq!(waterfall.ignored, [Ignored::ChartOptions]);
    for bad in [
        json!(["a", "b"]),
        json!(["a", 3]),
        json!([]),
        json!("amount"),
    ] {
        settings["graph.dimensions"] = bad;
        table(of("waterfall", settings.clone()));
    }
    table(of(
        "waterfall",
        json!({"graph.dimensions": "x", "graph.metrics": ["a", "b"]}),
    ));
    table(of(
        "waterfall",
        json!({"graph.dimensions": "x", "graph.metrics": "y", "waterfall.show_total": "false"}),
    ));
}

#[test]
fn a_region_name_alone_does_not_prove_a_saudi_map() {
    let mut settings = json!({"map.type": "region", "map.region": "saudi_arabia",
        "map.dimension": "area", "map.metric": ["amount"]});
    let regions = of("map", settings.clone());
    assert_eq!(regions.chart_type, ChartType::Map);
    assert_eq!(regions.config.x.as_deref(), Some("area"));
    assert_eq!(regions.config.y, ["amount"]);
    for kind in ["pin", "grid", "unknown"] {
        settings["map.type"] = json!(kind);
        table(of("map", settings.clone()));
    }
    settings["map.type"] = json!("region");
    for region in [
        json!("world_countries"),
        json!("us_states"),
        json!("custom"),
        Value::Null,
    ] {
        settings["map.region"] = region;
        table(of("map", settings.clone()));
    }
    table(of(
        "map",
        json!({"map.type":"region","map.dimension":"area","map.metric":"amount"}),
    ));
}

#[test]
fn multiple_groups_or_measures_and_unresolved_references_stay_tables() {
    for split in [
        json!({"rows":["a","b"],"columns":["c"],"values":["m"]}),
        json!({"rows":["a"],"columns":["b"],"values":["m","n"]}),
        json!({"rows":["a"],"columns":["a"],"values":["m"]}),
        json!({"rows":["a"],"columns":["b"],"values":[["aggregation",0]]}),
        json!({"rows":[["field",1,null]],"columns":["b"],"values":["m"]}),
        json!({"rows":["a"],"columns":["b"]}),
    ] {
        table(of("pivot", json!({"pivot_table.column_split":split})));
    }
}

#[test]
fn a_translated_pivot_requires_both_named_breakouts_and_one_named_measure() {
    let pivot = card(
        "pivot",
        json!({"pivot_table.column_split":{
        "rows":["b"],"columns":["a"],"values":["sum"]}}),
    );
    let mut output = Output {
        columns: vec!["a".into(), "b".into(), "sum".into()],
        breakouts: 2,
        aggregations: 1,
        definition: Err(Unfit::Shape("a test question")),
    };
    let result = chart(&pivot, Some(&output));
    assert_eq!(result.chart_type, ChartType::Pivot);
    assert_eq!(result.config.x.as_deref(), Some("b"));
    output.columns.swap(1, 2);
    table(chart(&pivot, Some(&output)));
    output.columns[2] = "missing".into();
    table(chart(&pivot, Some(&output)));
    output.columns = vec!["a".into(), "b".into(), "sum".into(), "count".into()];
    output.aggregations = 2;
    table(chart(&pivot, Some(&output)));
    table(chart(&card("waterfall", json!({})), Some(&output)));
}
