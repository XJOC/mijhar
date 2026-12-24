use bi_store::json_fields::PeriodComparison::{Custom, Previous, Year};
use serde_json::json;

use super::*;

const RIYADH: &str = "Asia/Riyadh";
const EXECUTION: &str = "2024-02-29 21:30:00";

fn at(text: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S").unwrap()
}

fn config(zone: &str, comparison: PeriodComparison) -> PeriodConfig {
    PeriodConfig {
        from: "since".into(),
        to: "until".into(),
        time_zone: zone.into(),
        coverage_start: "2023-01-01".into(),
        coverage_end: "2024-02-29".into(),
        custom_start: matches!(comparison, Custom).then(|| "2023-12-01".into()),
        comparison,
    }
}

fn values(start: &str, last: &str) -> FilterValues {
    FilterValues::from([
        ("since".into(), vec![start.into()]),
        ("until".into(), vec![last.into()]),
    ])
}

fn february(config: &PeriodConfig) -> Result<Plan, AppError> {
    plan(config, &values("2024-02-01", "2024-02-29"), at(EXECUTION))
}

fn bounds(plan: &Plan) -> Vec<(&str, &str)> {
    plan.segments
        .iter()
        .map(|s| (s.start.as_str(), s.end_exclusive.as_str()))
        .collect()
}

#[test]
fn selected_days_reproduce_the_february_shipping_totals_in_halalas() {
    for (zone, comparison, current, base) in [
        ("UTC", Previous, 22_400, 28_000),
        (RIYADH, Previous, 23_200, 29_000),
        ("UTC", Year, 22_400, 17_920),
        (RIYADH, Year, 22_400, 17_920),
        ("UTC", Custom, 22_400, 25_200),
        (RIYADH, Custom, 23_200, 26_100),
    ] {
        let plan = february(&config(zone, comparison)).unwrap();
        let mut totals = (0, 0);
        for (start, end) in bounds(&plan) {
            let mut date = day(start).unwrap();
            let end = day(end).unwrap();
            while date < end {
                match date.format("%Y-%m").to_string().as_str() {
                    "2024-02" => totals.0 += 800,
                    "2024-01" => totals.1 += 1_000,
                    "2023-01" | "2023-02" => totals.1 += 640,
                    "2023-12" => totals.1 += 900,
                    _ => panic!("unexpected shipping day {date}"),
                }
                date = date.succ_opt().unwrap();
            }
        }
        assert_eq!(totals, (current, base), "{zone} {comparison:?}");
    }
}

#[test]
fn previous_merges_adjacent_days_but_stops_before_local_today() {
    let utc = february(&config("UTC", Previous)).unwrap();
    assert_eq!(bounds(&utc), [("2024-01-04", "2024-02-29")]);
    assert_eq!(
        serde_json::to_value(utc.options).unwrap(),
        json!({
            "start": "2024-02-01",
            "endExclusive": "2024-03-01",
            "executedAt": "2024-02-29T21:30:00Z",
            "timeZone": "UTC",
            "comparison": "previous",
            "coverage": {"start": "2023-01-01", "endExclusive": "2024-03-01"}
        })
    );
    let riyadh = february(&config(RIYADH, Previous)).unwrap();
    assert_eq!(bounds(&riyadh), [("2024-01-03", "2024-03-01")]);
}

#[test]
fn annual_and_custom_never_request_the_days_between_windows() {
    for zone in ["UTC", RIYADH] {
        let annual = february(&config(zone, Year)).unwrap();
        assert_eq!(
            bounds(&annual),
            [("2023-02-01", "2023-03-01"), ("2024-02-01", "2024-02-29")]
        );
        let custom = february(&config(zone, Custom)).unwrap();
        let (base_end, end) = if zone == "UTC" {
            ("2023-12-29", "2024-02-29")
        } else {
            ("2023-12-30", "2024-03-01")
        };
        assert_eq!(
            bounds(&custom),
            [("2023-12-01", base_end), ("2024-02-01", end)]
        );
        let options = serde_json::to_value(custom.options).unwrap();
        assert_eq!(options["comparison"], "custom");
        assert_eq!(options["customStart"], "2023-12-01");
        assert_eq!(options["timeZone"], zone);
    }
}

#[test]
fn custom_adjacency_in_utc_becomes_an_overlap_in_riyadh() {
    let mut custom = config("UTC", Custom);
    custom.custom_start = Some("2024-01-04".into());
    assert_eq!(
        bounds(&february(&custom).unwrap()),
        [("2024-01-04", "2024-02-29")]
    );
    custom.time_zone = RIYADH.into();
    assert!(matches!(
        february(&custom),
        Err(AppError::Period(PeriodError::Overlap))
    ));
}

#[test]
fn first_midnight_opens_both_sides_together_and_a_past_end_stays_fixed() {
    let config = config(RIYADH, Previous);
    let first = values("2024-02-01", "2024-02-01");
    for instant in ["2024-01-29 00:00:00", "2024-02-01 20:59:59"] {
        let waiting = plan(&config, &first, at(instant)).unwrap();
        assert!(waiting.segments.is_empty());
        let options = serde_json::to_value(waiting.options).unwrap();
        assert_eq!(options["start"], "2024-02-01");
        assert_eq!(options["endExclusive"], "2024-02-02");
    }
    for instant in ["2024-02-01 21:00:00", EXECUTION] {
        let ready = plan(&config, &first, at(instant)).unwrap();
        assert_eq!(bounds(&ready), [("2024-01-31", "2024-02-02")]);
    }
}

#[test]
fn relative_filters_and_the_first_closed_day_share_the_board_clock() {
    let now = at(EXECUTION);
    for (zone, first, end) in [
        ("UTC", "2024-01-01", "2024-02-01"),
        (RIYADH, "2024-02-01", "2024-03-01"),
    ] {
        let offset = offset(zone).unwrap();
        let resolved = values(
            &Relative::Month(1).resolve(now, offset),
            &Relative::MonthEnd(1).resolve(now, offset),
        );
        let plan = plan(&config(zone, Previous), &resolved, now).unwrap();
        assert_eq!(plan.options.start, first);
        assert_eq!(plan.options.end_exclusive, end);
        assert_eq!(plan.segments.last().unwrap().end_exclusive, end);
    }
}

fn annual(start: &str, last: &str) -> Plan {
    let mut config = config("UTC", Year);
    config.coverage_end = "2025-03-01".into();
    plan(&config, &values(start, last), at("2025-03-02 00:00:00")).unwrap()
}

#[test]
fn annual_never_rolls_a_leap_day_into_march() {
    let lone = annual("2024-02-29", "2024-02-29");
    assert!(lone.segments.is_empty());
    let options = serde_json::to_value(lone.options).unwrap();
    assert_eq!(options["comparison"], "year");
    assert_eq!(options["start"], "2024-02-29");
    assert_eq!(options["endExclusive"], "2024-03-01");
    assert_eq!(
        bounds(&annual("2024-02-29", "2024-03-01")),
        [("2023-03-01", "2023-03-02"), ("2024-03-01", "2024-03-02")]
    );
}

#[test]
fn annual_splits_the_gap_on_either_side_and_unions_overlapping_years() {
    assert_eq!(
        bounds(&annual("2024-02-28", "2024-03-01")),
        [
            ("2023-02-28", "2023-03-02"),
            ("2024-02-28", "2024-02-29"),
            ("2024-03-01", "2024-03-02"),
        ]
    );
    assert_eq!(
        bounds(&annual("2025-02-28", "2025-03-01")),
        [
            ("2024-02-28", "2024-02-29"),
            ("2024-03-01", "2024-03-02"),
            ("2025-02-28", "2025-03-02"),
        ]
    );
    assert_eq!(
        bounds(&annual("2024-02-28", "2025-03-01")),
        [("2023-02-28", "2024-02-29"), ("2024-03-01", "2025-03-02")]
    );
}

#[test]
fn only_the_retained_days_must_be_covered_on_both_sides() {
    let uncovered = |config: &PeriodConfig| {
        let refused = february(config);
        matches!(refused, Err(AppError::Period(PeriodError::Coverage)))
    };
    let mut covered = config("UTC", Previous);
    covered.coverage_start = "2024-01-04".into();
    covered.coverage_end = "2024-02-28".into();
    assert!(february(&covered).is_ok());
    covered.coverage_start = "2024-01-05".into();
    assert!(uncovered(&covered));
    covered.coverage_start = "2023-02-01".into();
    covered.time_zone = RIYADH.into();
    assert!(uncovered(&covered));
    covered.comparison = Year;
    assert!(february(&covered).is_ok());
    covered.coverage_start = "2023-02-02".into();
    assert!(uncovered(&covered));
}

#[test]
fn malformed_dates_and_missing_or_repeated_filters_cannot_expand_the_window() {
    let config = config("UTC", Previous);
    let check = |input: &FilterValues| {
        assert!(matches!(
            plan(&config, input, at(EXECUTION)),
            Err(AppError::Period(PeriodError::Dates))
        ));
    };
    for invalid in [
        "",
        "@day:0",
        "2024-2-01",
        "2024-02-30",
        "2023-02-29",
        "2024-02-01 ",
        "0000-01-01",
        "2024-02-01T00:00Z",
    ] {
        check(&values(invalid, "2024-02-29"));
        check(&values("2024-02-01", invalid));
    }
    check(&values("2024-02-02", "2024-02-01"));
    check(&values("9999-12-31", "9999-12-31"));
    for name in ["since", "until"] {
        let mut input = values("2024-02-01", "2024-02-29");
        input.remove(name);
        check(&input);
        input.insert(name.into(), vec![]);
        check(&input);
        input.insert(name.into(), vec!["2024-02-01".into(); 2]);
        check(&input);
    }
}

#[test]
fn unknown_zone_bad_coverage_and_ambiguous_custom_settings_are_rejected() {
    for zone in ["", "+03:00", "America/New_York", "Asia/riyadh"] {
        assert!(february(&config(zone, Previous)).is_err());
    }
    let mut custom = config("UTC", Custom);
    for day in ["", "2023-02-29", "2022-12-31", "2024-02-01"] {
        custom.custom_start = Some(day.into());
        assert!(february(&custom).is_err());
    }
    custom.custom_start = None;
    assert!(february(&custom).is_err());
    let mut previous = config("UTC", Previous);
    previous.custom_start = Some("2023-12-01".into());
    assert!(february(&previous).is_err());
    previous.custom_start = None;
    for day in ["2023-02-29", "2022-12-31", "9999-12-31"] {
        previous.coverage_end = day.into();
        assert!(february(&previous).is_err());
    }
}

#[test]
fn eight_hundred_days_per_side_are_allowed_but_an_extra_day_is_rejected() {
    let mut config = config("UTC", Previous);
    config.coverage_start = "2020-10-23".into();
    config.coverage_end = "2025-03-11".into();
    let now = at("2025-03-12 00:00:00");
    let limit = values("2023-01-01", "2025-03-10");
    let full = plan(&config, &limit, now).unwrap();
    assert_eq!(bounds(&full), [("2020-10-23", "2025-03-11")]);
    config.coverage_start = "2020-01-01".into();
    let long = values("2023-01-01", "2025-03-11");
    for now in [now, at(EXECUTION)] {
        assert!(matches!(
            plan(&config, &long, now),
            Err(AppError::Period(PeriodError::Dates))
        ));
    }
}
