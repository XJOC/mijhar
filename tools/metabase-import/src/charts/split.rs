//! A second dimension: Metabase draws the first metric of such a card as one
//! series for each of its values.

use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::widget_rules::visual_config_fits;

use crate::builder::Output;
use crate::export::{self, Card};

/// The chart of a card with two dimensions. Its series are values, and no
/// chart here mixes lines with bars by value or lays such bars on their
/// side, so a combo and a row chart become upright bars.
pub(super) fn chart(
    card: &Card,
    named: ChartType,
    metrics: &[String],
    output: Option<&Output>,
) -> Option<(ChartType, VisualConfig)> {
    use ChartType::{Area, Bar, Combo, Hbar, Line};
    let chart_type = match named {
        Bar | Combo | Hbar => Bar,
        Line | Area => named,
        _ => return None,
    };
    let [axis, split]: [String; 2] = dimensions(card, output)?.try_into().ok()?;
    let config = VisualConfig {
        x: Some(axis),
        y: metrics.iter().take(1).cloned().collect(),
        col_col: Some(split),
        ..Default::default()
    };
    visual_config_fits(chart_type, &config).then_some((chart_type, config))
}

/// Whether the rows are grouped further than the chart shows, which leaves
/// one label on several rows.
pub(super) fn is_lost(card: &Card, output: Option<&Output>, config: &VisualConfig) -> bool {
    let shown = 1 + usize::from(config.col_col.is_some());
    let groups = output.map_or(0, |output| output.breakouts);
    dimensions(card, output).is_some_and(|all| all.len().max(groups) > shown)
}

/// The columns the chart is drawn by, the axis first: those the card saved,
/// while the result has them, else the groups of the question. `None` for a
/// display that is not drawn by dimensions.
fn dimensions(card: &Card, output: Option<&Output>) -> Option<Vec<String>> {
    let settings = &card.visualization_settings;
    let saved = match card.display.as_str() {
        "bar" | "line" | "area" | "combo" | "row" => &settings.graph_dimensions,
        "pie" => &settings.pie_dimension,
        _ => return None,
    };
    let saved = export::columns(saved.as_ref());
    let Some(output) = output else {
        return Some(saved);
    };
    if !saved.is_empty() && saved.iter().all(|name| output.columns.contains(name)) {
        return Some(saved);
    }
    let mut groups: Vec<String> = output
        .columns
        .iter()
        .take(output.breakouts)
        .cloned()
        .collect();
    // Metabase puts a date on the axis even when it is the second group.
    if output.dates == [false, true] {
        groups.reverse();
    }
    Some(groups)
}

#[cfg(test)]
mod tests {
    use bi_store::json_fields::{Goal, Stack};
    use serde_json::{Value, json};

    use super::*;
    use crate::builder;
    use crate::charts::{Chart, Ignored, chart as moved};
    use crate::classify::{Target, Targets};
    use crate::mbql::{Catalog, Context, Unfit};

    const TOLD: &[Ignored] = &[Ignored::ChartOptions];

    fn of(display: &str, settings: &Value, output: Option<&Output>) -> Chart {
        let card = json!({
            "id": 1, "name": "c", "display": display, "visualization_settings": settings
        });
        moved(&serde_json::from_value(card).unwrap(), output)
    }

    /// The axis, the metrics and the second dimension of a chart.
    fn axes(chart: &Chart) -> (Option<&str>, Vec<&str>, Option<&str>) {
        let config = &chart.config;
        let y = config.y.iter().map(String::as_str).collect();
        (config.x.as_deref(), y, config.col_col.as_deref())
    }

    fn saved(extra: Value) -> Value {
        let mut settings = json!({
            "graph.dimensions": ["day", "status"], "graph.metrics": ["total", "count"]
        });
        let extra = extra.as_object().unwrap().clone();
        settings.as_object_mut().unwrap().extend(extra);
        settings
    }

    /// What a question returns that counts by these groups, each a date or not.
    fn grouped(groups: &[(&str, bool)]) -> Output {
        let names = groups.iter().map(|(name, _)| *name).chain(["count"]);
        Output {
            columns: names.map(str::to_owned).collect(),
            breakouts: groups.len(),
            dates: groups.iter().map(|(_, date)| *date).collect(),
            aggregations: 1,
            non_additive_alias: None,
            definition: Err(Unfit::Shape("a test question")),
        }
    }

    #[test]
    fn the_values_of_a_second_dimension_are_the_series_of_the_first_metric() {
        use ChartType::{Area, Bar, Line};
        for (display, expected, ignored) in [
            ("bar", Bar, &[][..]),
            ("line", Line, &[]),
            ("area", Area, &[]),
            // Its lines, and the direction of its bars, are left out.
            ("combo", Bar, TOLD),
            ("row", Bar, TOLD),
        ] {
            let chart = of(display, &saved(json!({})), None);
            assert_eq!((chart.chart_type, chart.change), (expected, None));
            assert_eq!(axes(&chart), (Some("day"), vec!["total"], Some("status")));
            assert_eq!(chart.ignored, ignored, "{display}");
        }
    }

    #[test]
    fn a_split_chart_keeps_its_stacking_and_its_goal() {
        for (display, kind, stack) in [
            ("bar", json!("stacked"), Some(Stack::Stacked)),
            ("bar", json!("normalized"), Some(Stack::Percent)),
            ("bar", Value::Null, None),
            ("area", json!("normalized"), Some(Stack::Percent)),
            ("area", Value::Null, None),
        ] {
            let chart = of(display, &saved(json!({"stackable.stack_type": kind})), None);
            assert_eq!(chart.config.stack, stack, "{display} {kind}");
            assert!(chart.ignored.is_empty(), "{display} {kind}");
        }
        let unsaved = of("area", &saved(json!({})), None);
        assert_eq!(unsaved.config.stack, Some(Stack::Stacked));
        let goal = json!({"graph.show_goal": true, "graph.goal_value": 50});
        let chart = of("line", &saved(goal), None);
        let value = "50".to_owned();
        assert_eq!(chart.config.goal, Some(Goal::Value { value }));
        assert_eq!(chart.config.col_col.as_deref(), Some("status"));
    }

    #[test]
    fn a_value_with_a_kind_or_an_axis_of_its_own_is_reported() {
        for (series, told) in [
            (json!({"paid": {"display": "line"}}), true),
            (json!({"paid": {"axis": "right"}}), true),
            (json!({"paid": {"display": "bar", "axis": "left"}}), false),
            (json!({"paid": {"display": null, "color": "#fff"}}), false),
            // Left from before the card had a second dimension.
            (
                json!({"total": {"display": "line", "axis": "right"}}),
                false,
            ),
            (json!({"count": {"display": "line"}}), false),
        ] {
            let chart = of("bar", &saved(json!({"series_settings": series})), None);
            let expected = if told { TOLD } else { &[] };
            assert_eq!(chart.ignored, expected, "{series}");
            assert_eq!(chart.config.col_col.as_deref(), Some("status"), "{series}");
        }
        // The question names its columns where the card saved no metrics.
        let leftover = json!({"series_settings": {"count": {"axis": "right"}}});
        let output = grouped(&[("day", true), ("status", false)]);
        assert!(of("bar", &leftover, Some(&output)).ignored.is_empty());
    }

    #[test]
    fn a_question_that_saved_no_axes_is_split_by_its_second_group() {
        let (month, status, city) = (("month", true), ("status", false), ("city", false));
        for (groups, axis, split) in [
            ([month, status], "month", "status"),
            ([status, month], "month", "status"),
            ([status, city], "status", "city"),
        ] {
            let chart = of("bar", &json!({}), Some(&grouped(&groups)));
            assert_eq!(axes(&chart), (Some(axis), vec!["count"], Some(split)));
            assert!(chart.ignored.is_empty(), "{groups:?}");
        }
    }

    #[test]
    fn a_date_is_known_by_its_type_also_where_the_builder_cannot_write_the_question() {
        let catalog = Catalog::from_json(
            json!([
                {"id": 1, "name": "status", "table_id": 10, "base_type": "type/Text"},
                {"id": 2, "name": "day", "table_id": 10, "base_type": "type/Date"}
            ]),
            json!([{"id": 10, "name": "orders", "db_id": 2}]),
        );
        let count = json!([["count", {}]]);
        let mut card: Card = serde_json::from_value(json!({
            "id": 1, "name": "c", "display": "line", "visualization_settings": {},
            "dataset_query": {"lib/type": "mbql/query", "database": 2, "stages": [
                {"source-table": 10, "aggregation": count,
                 "breakout": [["field", {}, 1], ["field", {}, 2]]},
                {"aggregation": count,
                 "breakout": [["field", {}, "status"], ["field", {}, "day"]]}
            ]}
        }))
        .unwrap();
        card.database_id = Some(2);
        let targets = Targets::from([(2, Target::mysql(1, "shop".into(), "shop".into()))]);
        let context = Context::new(&catalog, std::slice::from_ref(&card));
        let native = builder::translate(&card, &[], &context, &targets).unwrap();
        let output = native.builder.unwrap();
        assert!(output.definition.is_err());
        let chart = moved(&card, Some(&output));
        assert_eq!(axes(&chart), (Some("day"), vec!["count"], Some("status")));
    }

    #[test]
    fn saved_dimensions_count_while_the_question_returns_them() {
        let (day, status) = (("day", true), ("status", false));
        let settings = json!({"graph.dimensions": ["status", "day"], "graph.metrics": ["count"]});
        let chosen = of("line", &settings, Some(&grouped(&[day, status])));
        assert_eq!(axes(&chosen), (Some("status"), vec!["count"], Some("day")));
        let gone = of("line", &settings, Some(&grouped(&[day])));
        assert_eq!(axes(&gone), (Some("day"), vec!["count"], None));
        assert!(gone.ignored.is_empty());
    }

    #[test]
    fn a_label_left_on_several_rows_is_reported_and_keeps_its_chart() {
        use ChartType::{Bar, Pie};
        let (day, status, city) = (("day", true), ("status", false), ("city", false));
        let two = grouped(&[day, status]);
        let three = grouped(&[day, status, city]);
        let one = json!({"graph.dimensions": ["day"], "graph.metrics": ["count"]});
        let rings = json!({"pie.dimension": ["status", "city"], "pie.metric": "total"});
        let same = json!({"graph.dimensions": ["day", "day"], "graph.metrics": ["total"]});
        for (display, settings, output, expected) in [
            ("bar", &one, Some(&two), Bar),
            ("bar", &json!({}), Some(&three), Bar),
            ("pie", &json!({}), Some(&two), Pie),
            ("pie", &rings, None, Pie),
            ("bar", &same, None, Bar),
        ] {
            let chart = of(display, settings, output);
            assert_eq!((chart.chart_type, chart.change), (expected, None));
            assert_eq!(chart.config.col_col, None, "{display} {settings}");
            assert_eq!(chart.ignored, TOLD, "{display} {settings}");
        }
        for display in ["table", "scalar", "funnel"] {
            let chart = of(display, &saved(json!({})), Some(&two));
            assert!(chart.ignored.is_empty(), "{display}");
        }
    }
}
