use bi_store::json_fields::PivotTotals;
use bi_store::models::ChartType;
use serde_json::{Value, json};

use super::tests::{HIDDEN_TOTALS, translate_pivot};
use crate::charts::{Ignored, chart};

fn stages(first: Value, last: &str) -> Value {
    let measure = if last == "count" {
        json!(["count", {}])
    } else {
        json!([last, {}, ["field", {"base-type":"type/Integer"}, "count"]])
    };
    json!([{
        "source-table": 10,
        "breakout": [["field", {}, 1], ["field", {}, 2], ["field", {}, 3]],
        "aggregation": [first]
    }, {
        "breakout": [["field", {}, "district"], ["field", {}, "year"]],
        "aggregation": [measure]
    }])
}

#[test]
fn a_final_sum_or_count_keeps_totals_even_after_a_distinct_count() {
    for func in ["sum", "count"] {
        let query = stages(json!(["distinct", {}, ["field", {}, 4]]), func);
        let (mut card, output) = translate_pivot(query, "district", func);
        assert!(output.definition.is_err());
        let settings = &mut card.visualization_settings.extra;
        settings.insert("pivot_table.show_column_totals".into(), json!(false));
        let result = chart(&card, Some(&output));
        assert_eq!(result.chart_type, ChartType::Pivot);
        assert_eq!(result.config.y, [func]);
        assert_eq!(
            result.config.totals,
            Some(PivotTotals {
                rows: true,
                cols: false
            })
        );
        assert!(result.ignored.is_empty());
    }
}

#[test]
fn the_final_aggregation_controls_totals_without_a_builder_definition() {
    for (func, alias) in [
        ("avg", "avg"),
        ("distinct", "count"),
        ("min", "min"),
        ("max", "max"),
    ] {
        let query = stages(json!(["count", {}]), func);
        let (card, output) = translate_pivot(query, "district", alias);
        assert!(output.definition.is_err());
        let result = chart(&card, Some(&output));
        assert_eq!(result.chart_type, ChartType::Pivot);
        assert_eq!(result.config.x.as_deref(), Some("district"));
        assert_eq!(result.config.col_col.as_deref(), Some("year"));
        assert_eq!(result.config.y, [alias]);
        assert_eq!(result.config.totals, Some(HIDDEN_TOTALS), "{func}");
        assert_eq!(result.ignored, [Ignored::ChartOptions]);
    }
}

#[test]
fn a_pivot_does_not_reuse_evidence_for_a_different_output_column() {
    let query = stages(json!(["count", {}]), "distinct");
    let (card, mut output) = translate_pivot(query, "district", "other");
    assert_eq!(chart(&card, Some(&output)).chart_type, ChartType::Table);
    output.columns[2] = "other".into();
    let result = chart(&card, Some(&output));
    assert_eq!(result.chart_type, ChartType::Pivot);
    assert_eq!(result.config.totals, None);
    assert!(result.ignored.is_empty());
}

#[test]
fn a_final_projection_does_not_inherit_the_inner_summary() {
    let query = json!([{
        "source-table": 10,
        "breakout": [["field", {}, 1], ["field", {}, 2]],
        "aggregation": [["avg", {}, ["field", {}, 3]]]
    }, {"limit": 10}]);
    let (card, output) = translate_pivot(query, "district", "avg");
    assert_eq!(output.columns, ["district", "year", "avg"]);
    assert_eq!(output.non_additive_alias, None);
    assert_eq!(chart(&card, Some(&output)).chart_type, ChartType::Table);
}

#[test]
fn a_single_uneditable_stage_uses_the_disambiguated_measure_alias() {
    let query = json!([{
        "source-table": 10,
        "filters": [["or", {}, ["is-null", {}, ["field", {}, 1]], ["=", {}, ["field", {}, 1], "A"]]],
        "breakout": [["field", {}, 4], ["field", {}, 2]],
        "aggregation": [["distinct", {}, ["field", {}, 3]]]
    }]);
    let (mut card, output) = translate_pivot(query, "count", "count_2");
    assert!(output.definition.is_err());
    assert_eq!(output.columns, ["count", "year", "count_2"]);
    for (rows, cols) in [(false, false), (true, false), (false, true), (true, true)] {
        let settings = &mut card.visualization_settings.extra;
        settings.insert("pivot_table.show_row_totals".into(), json!(rows));
        settings.insert("pivot_table.show_column_totals".into(), json!(cols));
        let result = chart(&card, Some(&output));
        assert_eq!(result.chart_type, ChartType::Pivot);
        assert_eq!(result.config.y, ["count_2"]);
        assert_eq!(result.config.totals, Some(HIDDEN_TOTALS));
        assert_eq!(
            result.ignored.as_slice(),
            (rows || cols).then_some(Ignored::ChartOptions).as_slice()
        );
    }
}

fn pivot_card(query: Value) -> crate::export::Card {
    let mut card = super::tests::card(
        "pivot",
        json!({
            "pivot_table.column_split":{"rows":["district"],"columns":["year"],"values":["sum"]}
        }),
    );
    card.dataset_query = serde_json::from_value(query).unwrap();
    card
}

#[test]
fn native_totals_require_an_explicit_choice_on_each_axis() {
    for query in [
        json!({"type":"native","native":{"query":"SELECT 1"}}),
        json!({"lib/type":"mbql/query","stages":[{"lib/type":"mbql.stage/native","native":"SELECT 1"}]}),
    ] {
        let choices = [None, Some(false), Some(true)];
        for rows in choices {
            for cols in choices {
                let mut card = pivot_card(query.clone());
                let options = &mut card.visualization_settings.extra;
                if let Some(show) = rows {
                    options.insert("pivot_table.show_row_totals".into(), json!(show));
                }
                if let Some(show) = cols {
                    options.insert("pivot_table.show_column_totals".into(), json!(show));
                }
                let result = chart(&card, None);
                assert_eq!(result.chart_type, ChartType::Pivot);
                assert_eq!(
                    result.config.totals,
                    Some(PivotTotals {
                        rows: rows == Some(true),
                        cols: cols == Some(true)
                    })
                );
                assert_eq!(
                    result.ignored.as_slice(),
                    (rows.is_none() || cols.is_none())
                        .then_some(Ignored::ChartOptions)
                        .as_slice()
                );
            }
        }
    }
}

#[test]
fn missing_or_conflicting_native_evidence_keeps_the_default() {
    for query in [
        Value::Null,
        json!({"type":"native"}),
        json!({"native":{"query":"SELECT 1"}}),
        json!({"type":"query","stages":[{"lib/type":"mbql.stage/native","native":"SELECT 1"}]}),
        json!({"type":"native","native":{"query":"SELECT 1"},"stages":[{"lib/type":"mbql.stage/mbql"}]}),
        json!({"stages":[{"lib/type":"mbql.stage/native","native":"SELECT 1"},{"limit":10}]}),
    ] {
        let result = chart(&pivot_card(query), None);
        assert_eq!(result.chart_type, ChartType::Pivot);
        assert_eq!(result.config.totals, None);
        assert!(result.ignored.is_empty());
    }
}
