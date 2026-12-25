//! The rules a card must meet before it is saved, which the admin routes and
//! the Metabase import both apply through `bi_store::widget_rules`.

use bi_store::json_fields::{
    Better, Click, Goal, KpiMode, PivotTotals, Range, Stack, VisualConfig,
};
use bi_store::models::ChartType;
use bi_store::repos::widgets::WidgetInput;
use bi_store::widget_rules::{content_fits, visual_config_fits};

const CHARTS: [ChartType; 15] = [
    ChartType::Kpi,
    ChartType::Line,
    ChartType::Bar,
    ChartType::Area,
    ChartType::Pie,
    ChartType::Table,
    ChartType::Hbar,
    ChartType::Combo,
    ChartType::Funnel,
    ChartType::Gauge,
    ChartType::Progress,
    ChartType::Pivot,
    ChartType::Map,
    ChartType::Waterfall,
    ChartType::Sankey,
];

fn strings(items: &[&str]) -> Vec<String> {
    items.iter().map(|item| (*item).to_owned()).collect()
}

fn range(min: &str, max: &str, cuts: &[&str]) -> Range {
    Range {
        min: min.to_owned(),
        max: max.to_owned(),
        cuts: strings(cuts),
    }
}

/// The settings a type cannot be saved without, over the axes `day` and
/// `total, rate`.
fn required(chart_type: ChartType) -> VisualConfig {
    let mut config = VisualConfig {
        x: Some("day".to_owned()),
        y: strings(&["total", "rate"]),
        ..Default::default()
    };
    if matches!(
        chart_type,
        ChartType::Pivot | ChartType::Map | ChartType::Waterfall | ChartType::Sankey
    ) {
        config.y.truncate(1);
    }
    match chart_type {
        ChartType::Pivot => config.col_col = Some("area".to_owned()),
        ChartType::Sankey => config.target = Some("area".to_owned()),
        ChartType::Progress => {
            config.goal = Some(Goal::Value {
                value: "100".to_owned(),
            })
        }
        ChartType::Gauge => config.range = Some(range("0", "100", &["60", "80"])),
        ChartType::Combo => config.lines = Some(strings(&["rate"])),
        _ => {}
    }
    config
}

/// Every chart type with `set` applied to its required settings: the types
/// that accept the setting are exactly `allowed`.
fn only_in(set: impl Fn(&mut VisualConfig), allowed: &[ChartType]) {
    for chart_type in CHARTS {
        let mut config = required(chart_type);
        set(&mut config);
        assert_eq!(
            visual_config_fits(chart_type, &config),
            allowed.contains(&chart_type),
            "{chart_type:?}"
        );
    }
}

#[test]
fn each_setting_is_accepted_in_its_own_types_and_refused_in_the_others() {
    only_in(|c| c.kpi_mode = Some(KpiMode::Series), &[ChartType::Kpi]);
    only_in(
        |c| c.better = Some(Better::Down),
        &[
            ChartType::Kpi,
            ChartType::Progress,
            ChartType::Gauge,
            ChartType::Waterfall,
        ],
    );
    only_in(|c| c.second_axis = Some(true), &[ChartType::Combo]);
    only_in(
        |c| {
            c.goal = Some(Goal::Column {
                column: "target".to_owned(),
            })
        },
        &[ChartType::Progress],
    );
    only_in(
        |c| c.range = Some(range("0", "10", &["3", "6"])),
        &[ChartType::Gauge],
    );
    only_in(|c| c.lines = Some(strings(&["total"])), &[ChartType::Combo]);
    // Every chart can turn clicking off or say "auto" outright; text cards
    // are held to the default config by `content_fits`.
    only_in(|c| c.click = Some(Click::Off), &CHARTS);
    only_in(|c| c.click = Some(Click::Auto), &CHARTS);
}

#[test]
fn a_type_that_needs_a_setting_is_refused_without_it() {
    let bare = VisualConfig {
        x: Some("day".to_owned()),
        y: strings(&["total", "rate"]),
        ..Default::default()
    };
    for chart_type in CHARTS {
        let needs = matches!(
            chart_type,
            ChartType::Progress
                | ChartType::Gauge
                | ChartType::Combo
                | ChartType::Pivot
                | ChartType::Waterfall
                | ChartType::Sankey
                | ChartType::Map
        );
        assert_eq!(
            visual_config_fits(chart_type, &bare),
            !needs,
            "{chart_type:?}"
        );
    }
}

#[test]
fn a_goal_value_is_a_decimal_above_zero_and_a_column_is_named() {
    let fits = |goal: Goal| {
        let config = VisualConfig {
            goal: Some(goal),
            ..Default::default()
        };
        visual_config_fits(ChartType::Progress, &config)
    };
    let value = |text: &str| Goal::Value {
        value: text.to_owned(),
    };
    for good in [
        "0.5",
        "500000.25",
        "0001",
        "10000000000000000000000000000.000000001",
    ] {
        assert!(fits(value(good)), "{good}");
    }
    for bad in [
        "0", "0.00", "-5", "", " 5", "5.", ".5", "1e3", "abc", "5,5", "٥",
    ] {
        assert!(!fits(value(bad)), "{bad:?}");
    }
    assert!(fits(Goal::Column {
        column: "monthly_target".to_owned()
    }));
    assert!(!fits(Goal::Column {
        column: "  ".to_owned()
    }));
}

#[test]
fn a_range_has_two_cuts_strictly_inside_its_ends_in_order() {
    let fits = |range: Range| {
        let config = VisualConfig {
            range: Some(range),
            ..Default::default()
        };
        visual_config_fits(ChartType::Gauge, &config)
    };
    assert!(fits(range("-50", "50", &["-10", "10"])));
    assert!(fits(range("9", "10", &["9.5", "9.75"])));
    assert!(fits(range("0", "1", &["0.30", "0.6"])));
    let bad = [
        range("0", "100", &[]),
        range("0", "100", &["50"]),
        range("0", "100", &["30", "60", "90"]),
        range("0", "100", &["0", "50"]),
        range("0", "100", &["50", "100"]),
        range("0", "100", &["80", "60"]),
        range("0", "100", &["60", "60.0"]),
        range("100", "0", &["60", "80"]),
        range("0", "100", &["a", "80"]),
        range("", "100", &["60", "80"]),
    ];
    for range in bad {
        let shown = format!("{range:?}");
        assert!(!fits(range), "{shown}");
    }
}

#[test]
fn lines_are_some_of_the_y_columns_but_not_all_of_them() {
    let fits = |y: &[&str], lines: &[&str]| {
        let config = VisualConfig {
            y: strings(y),
            lines: Some(strings(lines)),
            ..Default::default()
        };
        visual_config_fits(ChartType::Combo, &config)
    };
    assert!(fits(&["total", "rate"], &["rate"]));
    assert!(fits(&["total", "rate", "count"], &["count", "rate"]));
    for (y, lines) in [
        (&["total", "rate"][..], &[][..]),
        (&["total", "rate"], &["total", "rate"]),
        (&["total", "rate"], &["missing"]),
        (&["total", "rate"], &["rate", "rate"]),
        (&["total", "rate"], &[" "]),
    ] {
        assert!(!fits(y, lines), "{y:?} {lines:?}");
    }
}

#[test]
fn amount_columns_are_named_once_each() {
    let fits = |money: &[&str]| {
        let config = VisualConfig {
            money: strings(money),
            ..Default::default()
        };
        visual_config_fits(ChartType::Bar, &config)
    };
    assert!(fits(&[]));
    assert!(fits(&["total", "tax"]));
    assert!(!fits(&[" "]));
    assert!(!fits(&["total", "total"]));
}

fn card(chart_type: ChartType, body: Option<String>, width: i64, height: i64) -> WidgetInput {
    let text = chart_type.is_text();
    WidgetInput {
        question_id: None,
        builder: None,
        tab_id: None,
        title: if text {
            String::new()
        } else {
            "Total".to_owned()
        },
        chart_type,
        sql_query: if text {
            String::new()
        } else {
            "SELECT 1".to_owned()
        },
        body,
        visual_config: VisualConfig::default(),
        position: 0,
        width,
        height,
        // A card that runs a query names its database; a text card none.
        project_id: (!text).then_some(1),
        rows_sql: None,
    }
}

fn text(body: &str) -> WidgetInput {
    card(ChartType::Text, Some(body.to_owned()), 2, 2)
}

fn heading(body: &str) -> WidgetInput {
    card(ChartType::Heading, Some(body.to_owned()), 24, 1)
}

#[test]
fn a_text_card_holds_one_to_five_thousand_characters() {
    assert!(content_fits(&text("a")));
    assert!(content_fits(&text(&"ب".repeat(5000))));
    assert!(!content_fits(&text("")));
    assert!(!content_fits(&text(&"ب".repeat(5001))));
}

#[test]
fn a_heading_is_one_short_line_over_the_whole_grid_and_one_row() {
    assert!(content_fits(&heading("Sales")));
    assert!(content_fits(&heading(&"ب".repeat(120))));
    assert!(!content_fits(&heading(&"ب".repeat(121))));
    assert!(!content_fits(&heading("two\nlines")));
    assert!(!content_fits(&heading("")));
    let mut narrow = heading("Sales");
    narrow.width = 3;
    assert!(!content_fits(&narrow));
    let mut tall = heading("Sales");
    tall.height = 2;
    assert!(!content_fits(&tall));
}

#[test]
fn a_text_card_carries_nothing_but_its_text_and_a_chart_carries_no_text() {
    let mut titled = text("a");
    titled.title = "Title".to_owned();
    assert!(!content_fits(&titled));
    let mut with_sql = text("a");
    with_sql.sql_query = "SELECT 1".to_owned();
    assert!(!content_fits(&with_sql));
    let mut with_project = text("a");
    with_project.project_id = Some(1);
    assert!(!content_fits(&with_project));
    let mut with_axes = text("a");
    with_axes.visual_config.y = strings(&["total"]);
    assert!(!content_fits(&with_axes));
    assert!(!content_fits(&card(ChartType::Text, None, 2, 2)));

    assert!(content_fits(&card(ChartType::Bar, None, 2, 2)));
    let mut nowhere = card(ChartType::Bar, None, 2, 2);
    nowhere.project_id = None;
    assert!(!content_fits(&nowhere));
    assert!(!content_fits(&card(
        ChartType::Bar,
        Some("note".to_owned()),
        2,
        2
    )));
    let mut untitled = card(ChartType::Bar, None, 2, 2);
    untitled.title = " ".to_owned();
    assert!(!content_fits(&untitled));
    let mut no_sql = card(ChartType::Bar, None, 2, 2);
    no_sql.sql_query = String::new();
    assert!(!content_fits(&no_sql));
}

#[test]
fn a_rows_source_is_a_chart_s_and_not_blank() {
    let with = |chart_type, rows_sql: Option<&str>| {
        let mut input = card(chart_type, None, 2, 2);
        input.rows_sql = rows_sql.map(str::to_owned);
        input
    };
    assert!(content_fits(&with(ChartType::Bar, None)));
    assert!(content_fits(&with(
        ChartType::Bar,
        Some("SELECT * FROM orders")
    )));
    assert!(content_fits(&with(ChartType::Table, Some("  SELECT 1"))));
    for blank in ["", " ", " \n\t "] {
        assert!(
            !content_fits(&with(ChartType::Bar, Some(blank))),
            "{blank:?}"
        );
    }

    let mut note = text("a");
    note.rows_sql = Some("SELECT 1".to_owned());
    assert!(!content_fits(&note));
    let mut title = heading("a");
    title.rows_sql = Some("SELECT 1".to_owned());
    assert!(!content_fits(&title));
}

#[test]
fn table_labels_round_trip_and_reject_duplicate_names_and_excessive_widths() {
    let old = VisualConfig::default();
    assert!(
        serde_json::to_value(&old)
            .unwrap()
            .get("table_columns")
            .is_none()
    );
    let item = serde_json::json!({"name":"status","label":"State","values":{"active":"On"},"width":118,"hidden":false});
    let stored = serde_json::json!({"x":null,"y":[],"money":[],"table_columns":[item]});
    let mut read: VisualConfig = serde_json::from_value(stored.clone()).unwrap();
    assert_eq!(serde_json::to_value(&read).unwrap(), stored);
    assert!(visual_config_fits(ChartType::Table, &read));
    read.table_columns[0].width = Some(421);
    assert!(!visual_config_fits(ChartType::Table, &read));
    read.table_columns[0].width = None;
    read.table_columns.push(read.table_columns[0].clone());
    assert!(!visual_config_fits(ChartType::Table, &read));
    let mut invalid = stored;
    invalid["table_columns"][0]["other"] = true.into();
    assert!(serde_json::from_value::<VisualConfig>(invalid).is_err());
}

/// Every chart type with `set` applied over two value columns, without the
/// trimming `required` does for the types that read one.
fn stacks(columns: &[&str], lines: &[&str], stack: Stack, allowed: &[ChartType]) {
    for chart_type in [
        ChartType::Line,
        ChartType::Bar,
        ChartType::Area,
        ChartType::Hbar,
    ] {
        let config = VisualConfig {
            x: Some("day".to_owned()),
            y: strings(columns),
            stack: Some(stack),
            ..Default::default()
        };
        let fits = visual_config_fits(chart_type, &config);
        assert_eq!(
            fits,
            allowed.contains(&chart_type),
            "{chart_type:?} {columns:?}"
        );
    }
    let config = VisualConfig {
        x: Some("day".to_owned()),
        y: strings(columns),
        lines: (!lines.is_empty()).then(|| strings(lines)),
        stack: Some(stack),
        ..Default::default()
    };
    let fits = visual_config_fits(ChartType::Combo, &config);
    assert_eq!(
        fits,
        allowed.contains(&ChartType::Combo),
        "combo {columns:?}"
    );
}

/// `day` against one column, with a series for each value of `status`.
fn split() -> VisualConfig {
    VisualConfig {
        x: Some("day".to_owned()),
        y: strings(&["total"]),
        col_col: Some("status".to_owned()),
        ..Default::default()
    }
}

#[test]
fn a_bar_line_or_area_splits_one_column_by_a_second_dimension() {
    use ChartType::{Area, Bar, Line, Pivot};
    only_in(
        |c| {
            c.y.truncate(1);
            c.col_col = Some("status".to_owned());
        },
        &[Bar, Line, Area, Pivot],
    );
    for chart_type in [Bar, Line, Area] {
        let refused = |what: &str, change: fn(&mut VisualConfig)| {
            let mut config = split();
            change(&mut config);
            assert!(
                !visual_config_fits(chart_type, &config),
                "{chart_type:?} with {what}"
            );
        };
        refused("two values", |c| c.y = strings(&["total", "rate"]));
        refused("no value", |c| c.y.clear());
        refused("no axis", |c| c.x = None);
        refused("a blank axis", |c| c.x = Some(" ".to_owned()));
        refused("a blank split", |c| c.col_col = Some(String::new()));
        refused("the axis twice", |c| c.col_col = Some("day".to_owned()));
        refused("the value twice", |c| c.col_col = Some("total".to_owned()));
        refused("totals", |c| {
            c.totals = Some(PivotTotals {
                rows: true,
                cols: true,
            })
        });
    }
}

#[test]
fn the_series_of_a_second_dimension_stack_and_take_a_goal_line() {
    use ChartType::{Area, Bar, Line};
    for (chart_type, stacks) in [(Bar, true), (Area, true), (Line, false)] {
        for stack in [Stack::Stacked, Stack::Percent] {
            let mut config = split();
            config.stack = Some(stack);
            let fits = visual_config_fits(chart_type, &config);
            assert_eq!(fits, stacks, "{chart_type:?} {stack:?}");
        }
        let mut config = split();
        config.goal = Some(Goal::Value {
            value: "10".to_owned(),
        });
        assert!(visual_config_fits(chart_type, &config), "{chart_type:?}");
    }
}

#[test]
fn stacking_takes_two_columns_of_a_bar_area_or_combo() {
    use ChartType::{Area, Bar, Combo};
    for stack in [Stack::Stacked, Stack::Percent] {
        only_in(|c| c.stack = Some(stack), &[Bar, Area]);
        stacks(&["a", "b"], &[], stack, &[Bar, Area]);
        stacks(&["a", "b", "c"], &["c"], stack, &[Bar, Area, Combo]);
        stacks(&["a", "b"], &["b"], stack, &[Bar, Area]);
        stacks(&["a"], &[], stack, &[]);
        stacks(&["a", "a"], &[], stack, &[]);
    }
}

#[test]
fn a_chart_takes_a_fixed_goal_line_but_not_over_shares() {
    use ChartType::{Area, Bar, Combo, Line, Progress};
    let fixed = |value: &str| Goal::Value {
        value: value.to_owned(),
    };
    only_in(
        |c| c.goal = Some(fixed("10")),
        &[Line, Bar, Area, Combo, Progress],
    );
    only_in(|c| c.goal = Some(fixed("0")), &[]);
    for chart_type in [Line, Bar, Area, Combo] {
        let mut config = required(chart_type);
        config.y = strings(&["total", "rate", "count"]);
        config.goal = Some(fixed("10"));
        config.stack = (chart_type != Line).then_some(Stack::Stacked);
        assert!(visual_config_fits(chart_type, &config), "{chart_type:?}");
        config.stack = (chart_type != Line).then_some(Stack::Percent);
        let fits = visual_config_fits(chart_type, &config);
        assert_eq!(fits, chart_type == Line, "{chart_type:?}");
    }
}
