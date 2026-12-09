//! The conditions `builder::validate` checks: which fields each operation
//! owns, how many values it takes, and what a value must look like.

mod builder_common;

use bi_store::builder::Rule;

use builder_common::{accepted, at, condition, refused, with_condition};
use serde_json::{Value, json};

fn values(op: &str, list: &[&str]) -> Value {
    with_condition(condition(op, json!({ "values": list })))
}

#[test]
fn a_value_is_one_to_five_hundred_characters() {
    accepted(values("is", &[&"ب".repeat(500)]));
    assert_eq!(
        refused(values("is", &[&"ب".repeat(501)])),
        at("conditions[0].values[0]", Rule::BadLength)
    );
    assert_eq!(
        refused(values("is", &["a", ""])),
        at("conditions[0].values[1]", Rule::BadLength)
    );
}

#[test]
fn a_value_never_holds_a_backslash_or_a_template_mark() {
    for bad in ["a\\b", "{{x", "x}}", "[[x", "x]]"] {
        assert_eq!(
            refused(values("is", &[bad])),
            at("conditions[0].values[0]", Rule::ForbiddenText),
            "{bad}"
        );
    }
    accepted(values(
        "is",
        &["it's {fine} [too] 100% _ok_ -- ; /* select */"],
    ));
}

#[test]
fn a_like_value_holds_no_wildcard() {
    for op in ["contains", "starts_with"] {
        for bad in ["50%", "a_b", "%", "_"] {
            assert_eq!(
                refused(values(op, &[bad])),
                at("conditions[0].values[0]", Rule::ForbiddenText),
                "{op} {bad}"
            );
        }
        accepted(values(op, &["plain text"]));
    }
    accepted(values("is", &["50%", "a_b"]));
}

#[test]
fn how_many_values_each_operation_takes() {
    let hundred: Vec<String> = (0..100).map(|i| i.to_string()).collect();
    let over: Vec<String> = (0..101).map(|i| i.to_string()).collect();
    for op in ["is", "is_not", "eq", "ne"] {
        let one = ["1"];
        accepted(values(op, &one));
        accepted(values(
            op,
            &hundred.iter().map(String::as_str).collect::<Vec<_>>(),
        ));
        let over: Vec<&str> = over.iter().map(String::as_str).collect();
        assert_eq!(
            refused(values(op, &over)),
            at("conditions[0].values", Rule::BadCount),
            "{op}"
        );
        assert_eq!(
            refused(values(op, &[])),
            at("conditions[0].values", Rule::BadCount),
            "{op}"
        );
    }
    for op in [
        "contains",
        "starts_with",
        "gt",
        "gte",
        "lt",
        "lte",
        "on",
        "before",
        "after",
    ] {
        let one = if matches!(op, "on" | "before" | "after") {
            "2024-01-31"
        } else {
            "1"
        };
        accepted(values(op, &[one]));
        assert_eq!(
            refused(values(op, &[])),
            at("conditions[0].values", Rule::BadCount),
            "{op}"
        );
        assert_eq!(
            refused(values(op, &[one, one])),
            at("conditions[0].values", Rule::BadCount),
            "{op}"
        );
    }
    accepted(values("between", &["1", "2"]));
    for list in [&[][..], &["1"][..], &["1", "2", "3"][..]] {
        assert_eq!(
            refused(values("between", list)),
            at("conditions[0].values", Rule::BadCount)
        );
    }
}

#[test]
fn a_number_is_digits_with_an_optional_sign_and_fraction() {
    for good in [
        "0",
        "7",
        "-7",
        "007",
        "3.14",
        "-0.5",
        "12345678901234567890.123456789",
    ] {
        accepted(values("eq", &[good]));
        accepted(values("gt", &[good]));
    }
    for bad in [
        "", "1.", ".5", "+1", "1e3", "1,5", " 1", "1 ", "--1", "1.2.3", "٣", "abc", "0x10", "NaN",
    ] {
        let rule = if bad.is_empty() {
            Rule::BadLength
        } else {
            Rule::BadValue
        };
        for op in ["eq", "ne", "gt", "gte", "lt", "lte"] {
            assert_eq!(
                refused(values(op, &[bad])),
                at("conditions[0].values[0]", rule),
                "{op} {bad:?}"
            );
        }
    }
    assert_eq!(
        refused(values("between", &["1", "x"])),
        at("conditions[0].values", Rule::BadValue)
    );
}

#[test]
fn a_date_is_a_real_day_written_year_month_day() {
    for good in [
        "2024-02-29",
        "2000-02-29",
        "2023-12-31",
        "1999-01-01",
        "2024-04-30",
    ] {
        for op in ["on", "before", "after"] {
            accepted(values(op, &[good]));
        }
    }
    for bad in [
        "2023-02-29",
        "1900-02-29",
        "2024-13-01",
        "2024-00-10",
        "2024-01-00",
        "2024-04-31",
        "2024-1-01",
        "2024-01-1",
        "24-01-01",
        "2024/01/01",
        "2024-01-01 ",
        "2024-01-01T00:00",
        "٢٠٢٤-٠١-٠١",
        "0000-01-01",
        "today",
    ] {
        for op in ["on", "before", "after"] {
            assert_eq!(
                refused(values(op, &[bad])),
                at("conditions[0].values[0]", Rule::BadValue),
                "{op} {bad:?}"
            );
        }
    }
}

#[test]
fn between_takes_two_numbers_or_two_days_and_never_one_of_each() {
    accepted(values("between", &["1", "2.5"]));
    accepted(values("between", &["2024-01-01", "2024-01-31"]));
    for pair in [
        ["1", "2024-01-01"],
        ["2024-01-01", "1"],
        ["a", "b"],
        ["2024-02-30", "2024-03-01"],
    ] {
        assert_eq!(
            refused(values("between", &pair)),
            at("conditions[0].values", Rule::BadValue),
            "{pair:?}"
        );
    }
}

#[test]
fn text_operations_take_any_text() {
    for op in ["is", "is_not"] {
        accepted(values(op, &["completed", "12", "2024-01-01", "نص"]));
    }
}
