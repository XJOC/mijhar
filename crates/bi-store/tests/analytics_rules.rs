mod builder_common;
mod common;

use bi_store::builder::{BuilderDef, generate_pivot_sql, generate_sql};
use bi_store::models::ChartType;
use bi_store::repos::widgets::WidgetInput;
use bi_store::widget_rules::{content_fits, visual_config_fits};
use builder_common::{col, plain};
use common::TestResult;
use serde_json::{Value, json};

fn linked() -> Value {
    json!({
        "x": "city", "y": ["orders"],
        "board_link": {
            "dashboard_id": 2, "column": "city", "target": "delivery_city",
            "filters": [{"source": "month", "target": "purchased"}]
        }
    })
}

fn fits(kind: ChartType, visual: Value) -> TestResult<bool> {
    Ok(visual_config_fits(kind, &serde_json::from_value(visual)?))
}

// Each change still decodes, so rejection has to come from the rules.
fn rejects(
    kind: ChartType,
    visual: &Value,
    cases: impl IntoIterator<Item = (&'static str, Value)>,
) -> TestResult<()> {
    for (path, replacement) in cases {
        let mut invalid = visual.clone();
        *invalid.pointer_mut(path).ok_or(path)? = replacement;
        assert!(!fits(kind, invalid)?, "accepted change at {path}");
    }
    Ok(())
}

#[test]
fn a_link_must_use_the_pinned_category_of_a_chart_with_marks() -> TestResult<()> {
    let mut visual = linked();
    let cases = [
        ("/board_link/column", json!("orders")),
        ("/x", Value::Null),
        ("/y", json!(["city"])),
        ("/y", json!(["orders", "orders"])),
        ("/board_link/dashboard_id", json!(0)),
        ("/board_link/dashboard_id", json!(-1)),
        ("/board_link/dashboard_id", json!(9_007_199_254_740_992_i64)),
    ];
    rejects(ChartType::Bar, &visual, cases)?;
    for kind in [ChartType::Kpi, ChartType::Text, ChartType::Heading] {
        assert!(!fits(kind, visual.clone())?);
    }
    assert!(fits(ChartType::Bar, visual.clone())?);
    assert!(fits(ChartType::Table, visual.clone())?);
    let mut hidden = visual.clone();
    hidden["table_columns"] = json!([{"name": "city", "hidden": true}]);
    assert!(!fits(ChartType::Table, hidden)?);
    visual["click"] = json!("off");
    visual["y"] = json!([]);
    visual["board_link"]["filters"] = json!([]);
    assert!(fits(ChartType::Line, visual)?);
    Ok(())
}

#[test]
fn every_mapping_has_a_unique_source_and_a_unique_destination_including_the_mark() -> TestResult<()>
{
    let mut visual = linked();
    let cases = [
        ("/board_link/target", json!(" ")),
        ("/board_link/filters/0/source", json!("card")),
        ("/board_link/filters/0/target", json!("tab")),
        ("/board_link/filters/0/target", json!("delivery_city")),
        ("/board_link/filters/0/source", json!("m".repeat(65))),
        ("/board_link/filters/0/target", json!("month\nkey")),
    ];
    rejects(ChartType::Bar, &visual, cases)?;
    for (source, target) in [("month", "date"), ("date", "purchased")] {
        let mut repeated = visual.clone();
        repeated["board_link"]["filters"]
            .as_array_mut()
            .ok_or("missing link filters")?
            .push(json!({"source": source, "target": target}));
        assert!(!fits(ChartType::Bar, repeated)?);
    }
    let pairs: Vec<_> = (0..25)
        .map(|i| json!({"source": format!("s{i}"), "target": format!("t{i}")}))
        .collect();
    visual["board_link"]["filters"] = json!(&pairs[..24]);
    assert!(fits(ChartType::Bar, visual.clone())?);
    visual["board_link"]["filters"] = json!(pairs);
    assert!(!fits(ChartType::Bar, visual)?);
    Ok(())
}

#[test]
fn names_count_characters_and_must_be_unambiguous() -> TestResult<()> {
    let mut visual = linked();
    for (name, expected) in [
        ("م".repeat(64), true),
        ("م".repeat(65), false),
        (" ".into(), false),
        ("city ".into(), false),
        ("a\0b".into(), false),
    ] {
        visual["x"] = json!(name);
        visual["board_link"]["column"] = json!(name);
        assert_eq!(fits(ChartType::Bar, visual.clone())?, expected);
    }
    Ok(())
}

fn pivot() -> Value {
    json!({
        "x": "region", "col_col": "channel", "y": ["buyers"], "click": "off",
        "money": ["sales", "average"],
        "pivot_levels": {
            "children": ["city", "branch"],
            "measures": [
                {"as": "sales", "fn": "sum"}, {"as": "average", "fn": "avg"},
                {"as": "buyers", "fn": "distinct"}, {"as": "orders", "fn": "count"}
            ]
        }
    })
}

#[test]
fn pivot_dimensions_and_measures_share_one_namespace_with_the_control_columns() -> TestResult<()> {
    let mut visual = pivot();
    assert!(fits(ChartType::Pivot, visual.clone())?);
    let cases = [
        ("/x", json!("__LEVEL")),
        ("/col_col", json!("BRANCH")),
        ("/pivot_levels/children", json!([])),
        ("/pivot_levels/children", json!(["a", "b", "c"])),
        ("/pivot_levels/children/1", json!("City")),
        ("/pivot_levels/children/1", json!("sales")),
        ("/pivot_levels/children/0", json!("a".repeat(65))),
        ("/pivot_levels/measures/3/as", json!("__all")),
        ("/pivot_levels/measures/3/as", json!("BUYERS")),
        ("/pivot_levels/measures/3/as", json!(" ")),
        ("/pivot_levels/measures/3/as", json!("region")),
        ("/y", json!(["BUYERS"])),
        ("/y", json!(["sales", "buyers"])),
        ("/y", json!(["missing"])),
        ("/money", json!(["buyers"])),
        ("/money", json!(["orders"])),
        ("/money", json!(["region"])),
        ("/click", Value::Null),
        ("/click", json!("auto")),
    ];
    rejects(ChartType::Pivot, &visual, cases)?;
    visual["col_col"] = Value::Null;
    assert!(!fits(ChartType::Bar, visual)?);
    Ok(())
}

#[test]
fn levels_only_offer_one_to_four_supported_aggregates_and_never_enable_a_link() -> TestResult<()> {
    let mut visual = pivot();
    for op in ["min", "max", "stddev"] {
        rejects(
            ChartType::Pivot,
            &visual,
            [("/pivot_levels/measures/3/fn", json!(op))],
        )?;
    }
    visual["board_link"] = linked()["board_link"].take();
    visual["board_link"]["column"] = json!("region");
    assert!(!fits(ChartType::Pivot, visual.clone())?);
    visual["board_link"] = Value::Null;
    visual["pivot_levels"]["measures"]
        .as_array_mut()
        .ok_or("missing pivot measures")?
        .push(json!({"as": "more", "fn": "count"}));
    assert!(!fits(ChartType::Pivot, visual.clone())?);
    visual["pivot_levels"]["children"] = json!(["city"]);
    visual["pivot_levels"]["measures"] = json!([{"as": "buyers", "fn": "distinct"}]);
    visual["money"] = json!([]);
    assert!(fits(ChartType::Pivot, visual.clone())?);
    visual["pivot_levels"]["measures"] = json!([]);
    assert!(!fits(ChartType::Pivot, visual)?);
    Ok(())
}

fn series() -> Value {
    json!({
        "x": "day", "y": ["cost"], "kpi_mode": "series", "better": "down", "click": "off",
        "period": {
            "from": "start", "to": "end", "time_zone": "Asia/Riyadh",
            "coverage_start": "2023-01-01", "coverage_end": "2024-02-29",
            "comparison": "previous"
        }
    })
}

#[test]
fn a_period_needs_one_daily_series_two_filters_and_ordered_civil_dates() -> TestResult<()> {
    let mut visual = series();
    assert!(fits(ChartType::Kpi, visual.clone())?);
    let cases = [
        ("/kpi_mode", Value::Null),
        ("/kpi_mode", json!("single")),
        ("/click", json!("auto")),
        ("/x", Value::Null),
        ("/x", json!("cost")),
        ("/x", json!(" ")),
        ("/y", json!([])),
        ("/y", json!(["cost", "other"])),
        ("/y", json!(["x".repeat(65)])),
        ("/period/to", json!("start")),
        ("/period/from", json!("tab")),
        ("/period/to", json!(" end")),
        ("/period/time_zone", json!("local")),
        ("/period/coverage_start", json!("0000-01-01")),
        ("/period/coverage_start", json!("2024-03-01")),
        ("/period/coverage_start", json!("2023-02-29")),
        ("/period/coverage_end", json!("2024-2-29")),
        ("/period/coverage_end", json!("9999-12-31")),
        ("/period/coverage_end", json!("2024-02-29T00:00:00Z")),
    ];
    rejects(ChartType::Kpi, &visual, cases)?;
    visual["kpi_mode"] = Value::Null;
    visual["better"] = Value::Null;
    assert!(!fits(ChartType::Bar, visual)?);
    Ok(())
}

#[test]
fn only_custom_comparisons_supply_a_start_within_coverage() -> TestResult<()> {
    let mut visual = series();
    visual["period"]["time_zone"] = json!("UTC");
    visual["period"]["comparison"] = json!("year");
    assert!(fits(ChartType::Kpi, visual.clone())?);
    visual["period"]["custom_start"] = json!("2023-01-01");
    assert!(!fits(ChartType::Kpi, visual.clone())?);
    visual["period"]["comparison"] = json!("custom");
    assert!(fits(ChartType::Kpi, visual.clone())?);
    for bad in [
        Value::Null,
        json!("2023-02-29"),
        json!("2022-12-31"),
        json!("2024-03-01"),
    ] {
        visual["period"]["custom_start"] = bad;
        assert!(!fits(ChartType::Kpi, visual.clone())?);
    }
    Ok(())
}

#[test]
fn existing_cards_keep_automatic_axes_flat_pivots_and_manual_queries() -> TestResult<()> {
    let automatic = json!({"x": null, "y": [], "kpi_mode": "series"});
    assert!(fits(ChartType::Kpi, automatic)?);
    let flat = json!({"x": "city", "y": ["sales"], "col_col": "month"});
    assert!(fits(ChartType::Pivot, flat.clone())?);
    let mut input = card(ChartType::Pivot, flat)?;
    input.rows_sql = Some("SELECT 1".into());
    assert!(content_fits(&input));
    Ok(())
}

fn card(chart_type: ChartType, visual: Value) -> TestResult<WidgetInput> {
    Ok(WidgetInput {
        title: "Orders".into(),
        chart_type,
        visual_config: serde_json::from_value(visual)?,
        sql_query: "SELECT 1".into(),
        project_id: Some(1),
        question_id: None,
        tab_id: None,
        body: None,
        rows_sql: None,
        builder: None,
        position: 0,
        width: 6,
        height: 2,
    })
}

fn requires_generated_sql(mut input: WidgetInput, def: BuilderDef, sql: String) {
    assert!(!content_fits(&input));
    input.builder = Some(def);
    assert!(!content_fits(&input));
    input.sql_query = sql;
    assert!(content_fits(&input));
    input.rows_sql = Some("SELECT 1".into());
    assert!(!content_fits(&input));
}

#[test]
fn a_pivot_must_store_the_exact_query_generated_for_its_levels() -> TestResult<()> {
    let mut raw = plain();
    let group = |name: &str| json!({"column": col("orders", name), "as": name});
    raw["breakdowns"] = json!(["region", "city", "branch", "channel"].map(group));
    raw["measures"] = json!([
        {"as": "sales", "fn": "sum", "column": col("orders", "amount")},
        {"as": "average", "fn": "avg", "column": col("orders", "amount")},
        {"as": "buyers", "fn": "distinct", "column": col("orders", "buyer")},
        {"as": "orders", "fn": "count"}
    ]);
    let def = serde_json::from_value(raw)?;
    let input = card(ChartType::Pivot, pivot())?;
    let sql = generate_pivot_sql(&def, &input.visual_config)?;
    requires_generated_sql(input, def, sql);
    Ok(())
}

#[test]
fn matching_sql_alone_cannot_turn_an_average_into_a_period_sum() -> TestResult<()> {
    let mut raw = plain();
    raw["breakdowns"] = json!([
        {"column": col("orders", "placed"), "as": "day", "bucket": "day"}
    ]);
    raw["conditions"] = json!([
        {"column": col("orders", "placed"), "op": "filter_range", "from": "start", "to": "end"}
    ]);
    raw["measures"] = json!([{"column": col("orders", "amount"), "as": "cost", "fn": "sum"}]);
    let def = serde_json::from_value(raw.clone())?;
    let sql = generate_sql(&def)?;
    requires_generated_sql(card(ChartType::Kpi, series())?, def, sql);

    let mut input = card(ChartType::Kpi, series())?;
    let mut direct: BuilderDef = serde_json::from_value(raw.clone())?;
    direct.conditions.clear();
    input.sql_query = generate_sql(&direct)?;
    input.builder = Some(direct);
    assert!(content_fits(&input));
    for (path, bad) in [
        ("/measures/0/fn", json!("avg")),
        ("/measures/0/column/name", json!("placed")),
        ("/measures/0/as", json!("other")),
        ("/breakdowns/0/bucket", json!("month")),
        ("/breakdowns/0/as", json!("when")),
        ("/conditions/0/from", json!("wrong")),
        ("/conditions/0/column/name", json!("other")),
        ("/limit", json!(1)),
    ] {
        let mut changed = raw.clone();
        *changed.pointer_mut(path).ok_or(path)? = bad;
        let def = serde_json::from_value(changed)?;
        input.sql_query = generate_sql(&def)?;
        input.builder = Some(def);
        assert!(!content_fits(&input), "{path}");
    }
    Ok(())
}
