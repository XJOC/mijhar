//! The fields of a condition `builder::validate` checks besides its values:
//! which ones each operation owns, and what `last` and the filter operations need.

mod builder_common;

use bi_store::builder::Rule;
use builder_common::{accepted, at, condition, refused, with_condition};
use serde_json::{Value, json};

#[test]
fn operations_without_values_take_none() {
    for op in ["empty", "not_empty", "null", "not_null"] {
        accepted(with_condition(condition(op, json!({}))));
        assert_eq!(
            refused(with_condition(condition(op, json!({ "values": ["a"] })))),
            at("conditions[0].values", Rule::NotAllowed),
            "{op}"
        );
    }
}

const OPS: [&str; 22] = [
    "is",
    "is_not",
    "contains",
    "starts_with",
    "empty",
    "not_empty",
    "eq",
    "ne",
    "gt",
    "gte",
    "lt",
    "lte",
    "between",
    "on",
    "before",
    "after",
    "last",
    "null",
    "not_null",
    "filter",
    "filter_range",
    "filter_month",
];

/// Whether `field` is one of the fields `op` owns.
fn owns(op: &str, field: &str) -> bool {
    match op {
        "last" => matches!(field, "unit" | "count" | "current"),
        "filter" | "filter_month" => field == "filter",
        "filter_range" => matches!(field, "from" | "to"),
        "empty" | "not_empty" | "null" | "not_null" => false,
        _ => field == "values",
    }
}

/// The fields `op` needs, with valid values.
fn own_fields(op: &str) -> Value {
    match op {
        "last" => json!({ "unit": "day", "count": 1, "current": true }),
        "filter" | "filter_month" => json!({ "filter": "f" }),
        "filter_range" => json!({ "from": "f" }),
        "between" => json!({ "values": ["1", "2"] }),
        "on" | "before" | "after" => json!({ "values": ["2024-01-01"] }),
        "empty" | "not_empty" | "null" | "not_null" => json!({}),
        _ => json!({ "values": ["1"] }),
    }
}

#[test]
fn a_field_that_belongs_to_another_operation_is_refused() {
    let stray = [
        ("values", json!(["a"])),
        ("unit", json!("day")),
        ("count", json!(3)),
        ("current", json!(true)),
        ("filter", json!("f")),
        ("from", json!("f")),
        ("to", json!("f")),
    ];
    for op in OPS {
        accepted(with_condition(condition(op, own_fields(op))));
        for (field, sample) in stray.iter().filter(|(field, _)| !owns(op, field)) {
            let mut extra = own_fields(op);
            extra[field] = sample.clone();
            let path = format!("conditions[0].{field}");
            assert_eq!(
                refused(with_condition(condition(op, extra))),
                at(&path, Rule::NotAllowed),
                "{op} {field}"
            );
        }
    }
}

#[test]
fn an_operation_needs_the_fields_it_owns() {
    for op in ["is", "eq", "contains", "gt", "on", "between"] {
        assert_eq!(
            refused(with_condition(condition(op, json!({})))),
            at("conditions[0].values", Rule::Missing),
            "{op}"
        );
    }
    let last = |extra: Value| refused(with_condition(condition("last", extra)));
    assert_eq!(
        last(json!({ "count": 1, "current": true })),
        at("conditions[0].unit", Rule::Missing)
    );
    assert_eq!(
        last(json!({ "unit": "day", "current": true })),
        at("conditions[0].count", Rule::Missing)
    );
    assert_eq!(
        last(json!({ "unit": "day", "count": 1 })),
        at("conditions[0].current", Rule::Missing)
    );
    for op in ["filter", "filter_month"] {
        assert_eq!(
            refused(with_condition(condition(op, json!({})))),
            at("conditions[0].filter", Rule::Missing),
            "{op}"
        );
    }
}

#[test]
fn last_counts_one_to_a_thousand_units() {
    let last = |count: u32| {
        with_condition(condition(
            "last",
            json!({ "unit": "month", "count": count, "current": false }),
        ))
    };
    accepted(last(1));
    accepted(last(1000));
    assert_eq!(refused(last(0)), at("conditions[0].count", Rule::BadCount));
    assert_eq!(
        refused(last(1001)),
        at("conditions[0].count", Rule::BadCount)
    );
    for unit in ["day", "month", "quarter", "year"] {
        accepted(with_condition(condition(
            "last",
            json!({ "unit": unit, "count": 2, "current": true }),
        )));
    }
}

#[test]
fn a_range_filter_needs_at_least_one_side() {
    accepted(with_condition(condition(
        "filter_range",
        json!({ "from": "a" }),
    )));
    accepted(with_condition(condition(
        "filter_range",
        json!({ "to": "b" }),
    )));
    accepted(with_condition(condition(
        "filter_range",
        json!({ "from": "a", "to": "b" }),
    )));
    accepted(with_condition(condition(
        "filter_range",
        json!({ "from": "a", "to": null }),
    )));
    assert_eq!(
        refused(with_condition(condition("filter_range", json!({})))),
        at("conditions[0]", Rule::Missing)
    );
    assert_eq!(
        refused(with_condition(condition(
            "filter_range",
            json!({ "from": null, "to": null })
        ))),
        at("conditions[0]", Rule::Missing)
    );
}
