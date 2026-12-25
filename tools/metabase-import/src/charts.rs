//! The chart a Metabase card becomes: its type and the settings it reads.
//! Unsupported combinations retain the previous fallback (table or KPI).

mod rare;
mod series;
mod split;

use bi_store::json_fields::{Better, Goal, KpiMode, Range, VisualConfig};
use bi_store::models::ChartType;
use bi_store::widget_rules::visual_config_fits;
use serde_json::Value;

use crate::builder::{self, Output};
use crate::convert;
use crate::export::{self, Card, VisualizationSettings};

/// Why a card is not the chart its display names.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Change {
    /// The display has no mijhar chart.
    Table,
    /// The display has one, but its settings do not pass the check.
    Kpi,
}

/// A Metabase setting that has no mijhar counterpart and is left out.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Ignored {
    Stacking,
    Comparison,
    ChartOptions,
}

#[derive(Debug)]
pub(crate) struct Chart {
    pub(crate) chart_type: ChartType,
    pub(crate) config: VisualConfig,
    pub(crate) change: Option<Change>,
    pub(crate) ignored: Vec<Ignored>,
}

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
        "row" => Some(ChartType::Hbar),
        "combo" => Some(ChartType::Combo),
        "funnel" => Some(ChartType::Funnel),
        "gauge" => Some(ChartType::Gauge),
        "progress" => Some(ChartType::Progress),
        _ => None,
    }
}

/// `output` is what a translated question returns, which decides the axes;
/// a SQL question has none.
pub(crate) fn chart(card: &Card, output: Option<&Output>) -> Chart {
    let mut chart = drawn(card, output);
    // What the person saw and the chart does not have is said.
    let options = (shows_goal(card) && chart.config.goal.is_none())
        || split::is_lost(card, output, &chart.config)
        || series::loses_a_choice(card, chart.chart_type, &chart.config);
    let pile = series::loses_a_pile(card, chart.chart_type, &chart.config.y);
    for (lost, what) in [(options, Ignored::ChartOptions), (pile, Ignored::Stacking)] {
        if lost && !chart.ignored.contains(&what) {
            chart.ignored.push(what);
        }
    }
    chart
}

fn shows_goal(card: &Card) -> bool {
    let extra = &card.visualization_settings.extra;
    extra.get(export::SHOW_GOAL) == Some(&Value::Bool(true))
}

fn drawn(card: &Card, output: Option<&Output>) -> Chart {
    let mut ignored = ignored(card);
    if let Some((chart_type, config, has_omissions)) = rare::chart(card, output) {
        if has_omissions {
            ignored.push(Ignored::ChartOptions);
        }
        return Chart {
            chart_type,
            config,
            change: None,
            ignored,
        };
    }
    let saved = convert::visual_config(card);
    let base = match output {
        Some(output) => builder::axes(saved, output),
        None => saved,
    };
    let Some(named) = chart_type(&card.display) else {
        return Chart {
            chart_type: ChartType::Table,
            config: base,
            change: Some(Change::Table),
            ignored,
        };
    };
    let (chart_type, config) = split::chart(card, named, &base.y, output).unwrap_or_else(|| {
        let chart_type = series::chart_type(card, named, &base.y);
        (chart_type, settings(card, chart_type, base.clone()))
    });
    if visual_config_fits(chart_type, &config) {
        let config = with_options(card, chart_type, config);
        if config.stack.is_some() {
            ignored.retain(|one| *one != Ignored::Stacking);
        }
        return Chart {
            chart_type,
            config,
            change: None,
            ignored,
        };
    }
    Chart {
        chart_type: ChartType::Kpi,
        config: base,
        change: Some(Change::Kpi),
        ignored,
    }
}

/// The stacking and goal line of a chart, each only where the check takes it:
/// neither may cost the card its chart.
fn with_options(card: &Card, chart_type: ChartType, config: VisualConfig) -> VisualConfig {
    let stacked = VisualConfig {
        stack: series::stack(card),
        ..config.clone()
    };
    let config = if visual_config_fits(chart_type, &stacked) {
        stacked
    } else {
        config
    };
    let goal = card.visualization_settings.graph_goal_value.as_ref();
    let line = number(goal).filter(|_| shows_goal(card));
    // A progress card has its goal already, from its own setting.
    let Some(value) = line.filter(|_| config.goal.is_none()) else {
        return config;
    };
    let lined = VisualConfig {
        goal: Some(Goal::Value { value }),
        ..config.clone()
    };
    if visual_config_fits(chart_type, &lined) {
        lined
    } else {
        config
    }
}

/// `base` (the axes every chart reads) plus the settings of its own type.
fn settings(card: &Card, chart_type: ChartType, base: VisualConfig) -> VisualConfig {
    let settings = &card.visualization_settings;
    match chart_type {
        ChartType::Combo => VisualConfig {
            lines: Some(series::lines(card, &base.y)),
            second_axis: second_axis(settings, &base.y),
            ..base
        },
        ChartType::Funnel => VisualConfig {
            x: export::columns(settings.funnel_dimension.as_ref())
                .into_iter()
                .next(),
            y: export::columns(settings.funnel_metric.as_ref())
                .into_iter()
                .take(1)
                .collect(),
            ..base
        },
        ChartType::Gauge => VisualConfig {
            range: range(settings.gauge_segments.as_ref()),
            ..base
        },
        ChartType::Progress => VisualConfig {
            goal: number(settings.progress_goal.as_ref()).map(|value| Goal::Value { value }),
            ..base
        },
        ChartType::Kpi if card.display == "smartscalar" => VisualConfig {
            kpi_mode: Some(KpiMode::Series),
            better: (settings.scalar_switch == Some(Value::Bool(true))).then_some(Better::Down),
            ..base
        },
        _ => base,
    }
}

fn second_axis(settings: &VisualizationSettings, y: &[String]) -> Option<bool> {
    let series = settings.series_settings.as_ref()?;
    let mut all_left = !y.is_empty();
    for column in y {
        match series
            .get(column)
            .and_then(|value| value.get("axis"))
            .and_then(Value::as_str)
        {
            Some("right") => return Some(true),
            Some("left") => {}
            _ => all_left = false,
        }
    }
    all_left.then_some(false)
}

/// The first and last segment give the ends, and the first and last inner
/// boundary the two cuts. Fewer than three segments have no two cuts.
fn range(segments: Option<&Value>) -> Option<Range> {
    let segments = segments?.as_array()?;
    if segments.len() < 3 {
        return None;
    }
    let edge = |segment: Option<&Value>, key: &str| number(segment?.get(key));
    Some(Range {
        min: edge(segments.first(), "min")?,
        max: edge(segments.last(), "max")?,
        cuts: vec![
            edge(segments.first(), "max")?,
            edge(segments.get(segments.len() - 2), "max")?,
        ],
    })
}

/// A JSON number as the decimal text the settings hold. Anything else
/// (a string, a boolean) is not a number Metabase wrote.
fn number(value: Option<&Value>) -> Option<String> {
    value?.as_number().map(ToString::to_string)
}

fn ignored(card: &Card) -> Vec<Ignored> {
    let settings = &card.visualization_settings;
    let mut out = Vec::new();
    if series::saved_stack(settings).is_some_and(|saved| !saved.is_null()) {
        out.push(Ignored::Stacking);
    }
    let others = settings
        .scalar_comparisons
        .as_ref()
        .and_then(Value::as_array)
        .is_some_and(|all| {
            all.iter()
                .any(|c| c.get("type").and_then(Value::as_str) != Some("previousPeriod"))
        });
    if card.display == "smartscalar" && others {
        out.push(Ignored::Comparison);
    }
    out
}

#[cfg(test)]
mod tests {
    use bi_store::json_fields::{Better, Goal, KpiMode, Range, Stack};
    use serde_json::{Value, json};

    use super::*;

    fn card(display: &str, settings: Value) -> Card {
        serde_json::from_value(json!({
            "id": 1, "name": "c", "display": display, "visualization_settings": settings
        }))
        .unwrap()
    }

    fn of(display: &str, settings: Value) -> Chart {
        chart(&card(display, settings), None)
    }

    fn strings(items: &[&str]) -> Vec<String> {
        items.iter().map(|item| (*item).to_owned()).collect()
    }

    fn segments(bounds: &[i64]) -> Value {
        let pairs: Vec<Value> = bounds
            .windows(2)
            .map(|w| json!({"min": w[0], "max": w[1], "color": "#fff", "label": ""}))
            .collect();
        json!({"gauge.segments": pairs})
    }

    #[test]
    fn every_display_the_contract_lists_has_its_chart() {
        let cases = [
            ("scalar", ChartType::Kpi),
            ("line", ChartType::Line),
            ("bar", ChartType::Bar),
            ("area", ChartType::Area),
            ("pie", ChartType::Pie),
            ("table", ChartType::Table),
            ("row", ChartType::Hbar),
            ("smartscalar", ChartType::Kpi),
        ];
        for (display, expected) in cases {
            assert_eq!(of(display, json!({})).chart_type, expected, "{display}");
        }
        let funnel = of("funnel", json!({}));
        assert_eq!(
            (funnel.chart_type, funnel.change),
            (ChartType::Funnel, None)
        );
    }

    #[test]
    fn a_display_without_a_chart_stays_a_table() {
        for display in [
            "object",
            "map",
            "pivot",
            "sankey",
            "scatter",
            "waterfall",
            "",
        ] {
            let chart = of(display, json!({}));
            assert_eq!(chart.chart_type, ChartType::Table, "{display}");
            assert_eq!(chart.change, Some(Change::Table), "{display}");
        }
    }

    #[test]
    fn a_row_chart_reads_its_axes_and_leaves_stacking_out() {
        let settings = json!({"graph.dimensions": ["status"], "graph.metrics": ["total"],
                              "stackable.stack_type": "stacked"});
        let chart = of("row", settings);
        assert_eq!(chart.chart_type, ChartType::Hbar);
        assert_eq!(chart.config.x.as_deref(), Some("status"));
        assert_eq!(chart.config.y, ["total"]);
        assert_eq!(chart.ignored, [Ignored::Stacking]);
        assert!(
            of("row", json!({"stackable.stack_type": null}))
                .ignored
                .is_empty()
        );
    }

    fn series(display: &str, extra: Value) -> Chart {
        let mut settings = json!({"graph.dimensions": ["day"], "graph.metrics": ["a", "b"]});
        let extra = extra.as_object().unwrap().clone();
        settings.as_object_mut().unwrap().extend(extra);
        of(display, settings)
    }

    #[test]
    fn stacking_moves_where_the_chart_takes_it_and_is_reported_elsewhere() {
        for (kind, stack) in [("stacked", Stack::Stacked), ("normalized", Stack::Percent)] {
            for display in ["bar", "area"] {
                let chart = series(display, json!({"stackable.stack_type": kind}));
                assert_eq!(chart.config.stack, Some(stack), "{display} {kind}");
                assert!(chart.ignored.is_empty(), "{display} {kind}");
            }
        }
        for (display, kind) in [("line", "stacked"), ("row", "stacked"), ("bar", "other")] {
            let chart = series(display, json!({"stackable.stack_type": kind}));
            assert_eq!(chart.config.stack, None, "{display} {kind}");
            assert_eq!(chart.ignored, [Ignored::Stacking], "{display} {kind}");
            assert_eq!(chart.change, None, "{display} {kind}");
        }
        let one = of(
            "bar",
            json!({"graph.metrics": ["a"], "stackable.stack_type": "stacked"}),
        );
        assert_eq!((one.chart_type, one.config.stack), (ChartType::Bar, None));
        assert_eq!(one.ignored, [Ignored::Stacking]);
    }

    #[test]
    fn an_area_chart_that_saved_no_choice_is_stacked_as_metabase_draws_it() {
        let unsaved = series("area", json!({}));
        assert_eq!(unsaved.config.stack, Some(Stack::Stacked));
        assert!(unsaved.ignored.is_empty());
        let off = series("area", json!({"stackable.stack_type": null}));
        assert_eq!(off.config.stack, None);
        assert!(off.ignored.is_empty());
        let single = of("area", json!({"graph.metrics": ["a"]}));
        assert_eq!(single.config.stack, None);
        assert!(single.ignored.is_empty());
        for display in ["bar", "line", "combo"] {
            assert_eq!(series(display, json!({})).config.stack, None, "{display}");
        }
    }

    #[test]
    fn a_shown_goal_that_cannot_be_drawn_is_reported() {
        let goal = |value: Value| json!({"graph.show_goal": true, "graph.goal_value": value});
        let mut shares = goal(json!(50));
        shares["stackable.stack_type"] = json!("normalized");
        for (display, settings) in [
            ("bar", shares),
            ("row", goal(json!(50))),
            ("table", goal(json!(50))),
            ("bar", goal(json!(0))),
            ("line", goal(json!(-1))),
            ("bar", goal(json!("target"))),
            ("bar", json!({"graph.show_goal": true})),
        ] {
            let chart = series(display, settings.clone());
            let expected = [Ignored::ChartOptions];
            assert_eq!(chart.ignored, expected, "{display} {settings}");
        }
        for settings in [goal(json!(50)), json!({"graph.goal_value": 0})] {
            assert!(series("bar", settings).ignored.is_empty());
        }
    }

    #[test]
    fn a_shown_goal_becomes_the_line_of_a_chart_that_takes_one() {
        let goal = |value: i64| json!({"graph.show_goal": true, "graph.goal_value": value});
        let expected = Some(Goal::Value {
            value: "50".to_owned(),
        });
        for display in ["bar", "line", "area"] {
            assert_eq!(series(display, goal(50)).config.goal, expected, "{display}");
        }
        for (display, settings) in [
            ("row", goal(50)),
            ("bar", goal(0)),
            ("bar", json!({"graph.goal_value": 50})),
            (
                "bar",
                json!({"graph.show_goal": false, "graph.goal_value": 50}),
            ),
        ] {
            let chart = series(display, settings.clone());
            assert_eq!(chart.config.goal, None, "{display} {settings}");
            assert_eq!(chart.change, None, "{display} {settings}");
        }
        let mut shares = goal(50);
        shares["stackable.stack_type"] = json!("normalized");
        let chart = series("bar", shares);
        assert_eq!(
            (chart.config.stack, chart.config.goal),
            (Some(Stack::Percent), None)
        );
    }

    #[test]
    fn a_combo_draws_the_line_and_area_series_as_lines() {
        let settings = json!({
            "graph.dimensions": ["day"], "graph.metrics": ["total", "rate", "count"],
            "series_settings": {"rate": {"display": "line"}, "count": {"display": "area"},
                                "total": {"display": "bar"}}
        });
        let chart = of("combo", settings);
        assert_eq!(chart.chart_type, ChartType::Combo);
        assert_eq!(chart.config.lines, Some(strings(&["rate", "count"])));
        assert_eq!(chart.config.second_axis, None);
    }

    #[test]
    fn a_combo_reads_axis_assignments_only_for_charted_series() {
        for (bar_axis, line_axis, unused_axis, expected) in [
            (Some("left"), Some("right"), None, Some(true)),
            (None, Some("right"), None, Some(true)),
            (Some("left"), Some("left"), Some("right"), Some(false)),
            (Some("left"), None, None, None),
            (None, None, Some("right"), None),
            (Some("left"), Some("auto"), None, None),
        ] {
            let settings = json!({
                "graph.metrics": ["total", "rate"],
                "series_settings": {
                    "total": {"display": "bar", "axis": bar_axis},
                    "rate": {"display": "line", "axis": line_axis},
                    "unused": {"axis": unused_axis}
                }
            });
            let chart = of("combo", settings);
            assert_eq!(chart.chart_type, ChartType::Combo);
            assert_eq!(
                chart.config.second_axis, expected,
                "{bar_axis:?}, {line_axis:?}, {unused_axis:?}"
            );
        }
    }

    /// A card of `display` whose columns `a`, `b`… saved these kinds.
    fn kinds(display: &str, kinds: &[Option<&str>], extra: Value) -> Chart {
        let columns = || ('a'..).map(String::from).zip(kinds);
        let mut settings = json!({
            "graph.dimensions": ["day"],
            "graph.metrics": columns().map(|(column, _)| column).collect::<Vec<_>>(),
            "series_settings": columns()
                .map(|(column, kind)| (column, json!({"display": kind})))
                .collect::<serde_json::Map<_, _>>()
        });
        let extra = extra.as_object().unwrap().clone();
        settings.as_object_mut().unwrap().extend(extra);
        of(display, settings)
    }

    #[test]
    fn the_kind_of_each_series_decides_the_chart() {
        use ChartType::{Area, Bar, Combo, Hbar, Line};
        let (bar, line, area) = (Some("bar"), Some("line"), Some("area"));
        for (display, saved, expected, lines) in [
            ("bar", [None, line], Combo, Some("b")),
            ("line", [bar, None], Combo, Some("b")),
            ("area", [None, bar], Combo, Some("a")),
            // A combo that saved nothing starts with a line.
            ("combo", [None, None], Combo, Some("a")),
            ("combo", [bar, None], Bar, None),
            ("combo", [None, line], Line, None),
            ("combo", [area, area], Area, None),
            ("bar", [line, line], Line, None),
            ("line", [area, None], Line, None),
            ("bar", [Some("scatter"), None], Bar, None),
            ("row", [line, None], Hbar, None),
        ] {
            let chart = kinds(display, &saved, json!({}));
            let lines = lines.map(|column| strings(&[column]));
            assert_eq!(
                (chart.chart_type, chart.config.lines, chart.change),
                (expected, lines, None),
                "{display} {saved:?}"
            );
        }
    }

    #[test]
    fn what_a_metric_saved_does_not_reach_the_series_of_a_second_dimension() {
        let settings = json!({"graph.dimensions": ["day", "status"], "graph.metrics": ["total"],
                              "series_settings": {"total": {"display": "line"}}});
        for display in ["bar", "combo"] {
            let chart = of(display, settings.clone());
            assert_eq!(
                (chart.chart_type, chart.change, chart.config.lines),
                (ChartType::Bar, None, None),
                "{display}"
            );
        }
    }

    #[test]
    fn a_right_axis_that_only_some_series_have_is_reported_outside_a_combo() {
        let on = |axes: [Option<&str>; 2]| json!({"series_settings": {"a": {"axis": axes[0]}, "b": {"axis": axes[1]}}});
        let (left, right) = (Some("left"), Some("right"));
        for (axes, told) in [
            ([None, right], true),
            ([right, left], true),
            ([right, right], false),
            ([left, None], false),
        ] {
            for display in ["bar", "line", "area"] {
                let chart = series(display, on(axes));
                let expected: &[Ignored] = if told { &[Ignored::ChartOptions] } else { &[] };
                assert_eq!(chart.ignored, expected, "{display} {axes:?}");
            }
            assert!(series("combo", on(axes)).ignored.is_empty(), "{axes:?}");
        }
        let alone = json!({"graph.metrics": ["a"], "series_settings": {"a": {"axis": "right"}}});
        assert!(of("bar", alone).ignored.is_empty());
    }

    #[test]
    fn a_line_stays_out_of_the_pile_and_a_pile_of_areas_drawn_as_lines_is_reported() {
        let (bar, line, area) = (Some("bar"), Some("line"), Some("area"));
        let saved = json!({"stackable.stack_type": "stacked"});
        let stacked = Some(Stack::Stacked);
        let told: &[Ignored] = &[Ignored::Stacking];
        for (display, series, settings, expected, stack, ignored) in [
            (
                "bar",
                vec![bar, bar, line],
                &saved,
                ChartType::Combo,
                stacked,
                &[][..],
            ),
            ("bar", vec![bar, line], &saved, ChartType::Combo, None, told),
            (
                "combo",
                vec![bar, bar, area],
                &saved,
                ChartType::Combo,
                stacked,
                &[],
            ),
            (
                "combo",
                vec![bar, bar, area, area],
                &saved,
                ChartType::Combo,
                stacked,
                told,
            ),
            (
                "area",
                vec![None, None, line],
                &json!({}),
                ChartType::Line,
                None,
                told,
            ),
            (
                "area",
                vec![None, line],
                &json!({}),
                ChartType::Line,
                None,
                &[],
            ),
        ] {
            let chart = kinds(display, &series, settings.clone());
            assert_eq!(
                (chart.chart_type, chart.config.stack),
                (expected, stack),
                "{display} {series:?}"
            );
            assert_eq!(chart.ignored, ignored, "{display} {series:?}");
        }
    }

    #[test]
    fn the_older_stacking_key_counts_while_the_newer_one_is_absent() {
        for (saved, stack) in [
            (json!(true), Stack::Stacked),
            (json!("stacked"), Stack::Stacked),
            (json!("normalized"), Stack::Percent),
        ] {
            let chart = series("bar", json!({"stackable.stacked": saved}));
            assert_eq!(chart.config.stack, Some(stack), "{saved}");
            assert!(chart.ignored.is_empty(), "{saved}");
        }
        let newer = json!({"stackable.stacked": true, "stackable.stack_type": null});
        let off = json!({"stackable.stacked": false});
        for (display, settings, stack) in [
            ("area", newer, None),
            ("bar", off.clone(), None),
            ("area", off, Some(Stack::Stacked)),
        ] {
            let chart = series(display, settings.clone());
            assert_eq!(chart.config.stack, stack, "{display} {settings}");
            assert!(chart.ignored.is_empty(), "{display} {settings}");
        }
    }

    #[test]
    fn a_funnel_reads_its_columns_when_it_has_them() {
        let chart = of(
            "funnel",
            json!({"funnel.dimension": "step", "funnel.metric": "users"}),
        );
        assert_eq!(chart.config.x.as_deref(), Some("step"));
        assert_eq!(chart.config.y, ["users"]);
        let bare = of("funnel", json!({}));
        assert_eq!((bare.config.x, bare.config.y), (None, Vec::new()));
        assert_eq!(bare.change, None);
    }

    #[test]
    fn a_gauge_takes_its_ends_and_inner_cuts_from_the_segments() {
        let cases = [
            (vec![0, 60, 80, 100], ("0", "100", ["60", "80"])),
            (vec![0, 10, 20, 30, 100], ("0", "100", ["10", "30"])),
            (vec![-5, 0, 5, 10, 15, 20], ("-5", "20", ["0", "15"])),
        ];
        for (bounds, (min, max, cuts)) in cases {
            let chart = of("gauge", segments(&bounds));
            let expected = Range {
                min: min.to_owned(),
                max: max.to_owned(),
                cuts: strings(&cuts),
            };
            assert_eq!(chart.chart_type, ChartType::Gauge, "{bounds:?}");
            assert_eq!(chart.config.range, Some(expected), "{bounds:?}");
        }
    }

    #[test]
    fn a_gauge_with_fewer_than_three_segments_or_a_bad_scale_becomes_a_kpi() {
        for settings in [
            segments(&[0, 100]),
            segments(&[0, 50, 50, 100]),
            json!({"gauge.segments": []}),
            json!({"gauge.segments": [{"min": 0, "max": 5}, {"min": 5}, {"max": 9}]}),
            json!({}),
        ] {
            let chart = of("gauge", settings.clone());
            assert_eq!(chart.chart_type, ChartType::Kpi, "{settings}");
            assert_eq!(chart.change, Some(Change::Kpi), "{settings}");
            assert_eq!(chart.config.range, None);
        }
    }

    #[test]
    fn a_progress_takes_its_goal_and_a_goal_of_zero_becomes_a_kpi() {
        let chart = of("progress", json!({"progress.goal": 500000}));
        assert_eq!(chart.chart_type, ChartType::Progress);
        assert_eq!(
            chart.config.goal,
            Some(Goal::Value {
                value: "500000".to_owned()
            })
        );
        let decimal = of("progress", json!({"progress.goal": 2.5}));
        assert_eq!(
            decimal.config.goal,
            Some(Goal::Value {
                value: "2.5".to_owned()
            })
        );
        for bad in [
            json!({"progress.goal": 0}),
            json!({"progress.goal": -3}),
            json!({}),
        ] {
            assert_eq!(of("progress", bad).chart_type, ChartType::Kpi);
        }
    }

    #[test]
    fn a_smart_scalar_is_a_series_kpi_and_a_switch_makes_down_the_good_way() {
        let plain = of("smartscalar", json!({"scalar.field": "total"}));
        assert_eq!(plain.chart_type, ChartType::Kpi);
        assert_eq!(plain.config.kpi_mode, Some(KpiMode::Series));
        assert_eq!(plain.config.better, None);
        assert_eq!(plain.config.y, ["total"]);
        let switched = of(
            "smartscalar",
            json!({"scalar.switch_positive_negative": true}),
        );
        assert_eq!(switched.config.better, Some(Better::Down));
        let off = of(
            "smartscalar",
            json!({"scalar.switch_positive_negative": false}),
        );
        assert_eq!(off.config.better, None);
    }

    #[test]
    fn only_the_previous_period_comparison_is_moved() {
        let comparison =
            |kind: &str| json!({"scalar.comparisons": [{"id": "1", "type": kind, "value": 3}]});
        let previous = of("smartscalar", comparison("previousPeriod"));
        assert!(previous.ignored.is_empty());
        let ago = of("smartscalar", comparison("periodsAgo"));
        assert_eq!(ago.chart_type, ChartType::Kpi);
        assert_eq!(ago.config.kpi_mode, Some(KpiMode::Series));
        assert_eq!(ago.change, None);
        assert_eq!(ago.ignored, [Ignored::Comparison]);
    }

    #[test]
    fn a_plain_scalar_reads_no_series_settings() {
        let chart = of("scalar", json!({"scalar.field": "revenue"}));
        assert_eq!(chart.config.kpi_mode, None);
        assert_eq!(chart.config.y, ["revenue"]);
        assert_eq!(chart.change, None);
    }
}
