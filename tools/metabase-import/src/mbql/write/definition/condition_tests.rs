//! The conditions a question gets as builder conditions, and the ones the
//! builder has no operation for.

use serde_json::{Value, json};

use super::tests::{conditions_of, def, orders, unfit};
use crate::mbql::write::testing::fld;

#[test]
fn text_conditions_keep_their_values_and_negation() {
    let status = || fld(3);
    let got = conditions_of(vec![
        json!(["=", {}, status(), "a", "b"]),
        json!(["!=", {}, status(), "void"]),
        json!(["contains", {"case-sensitive": false}, status(), "pen"]),
        json!(["starts-with", {}, status(), "pen"]),
        json!(["is-empty", {}, status()]),
        json!(["not-empty", {}, status()]),
        json!(["is-null", {}, status()]),
        json!(["not-null", {}, status()]),
    ]);
    let ops: Vec<(&str, Option<&Value>)> = got
        .as_array()
        .unwrap()
        .iter()
        .map(|c| (c["op"].as_str().unwrap(), c.get("values")))
        .collect();
    let a_b = json!(["a", "b"]);
    let void = json!(["void"]);
    let pen = json!(["pen"]);
    assert_eq!(
        ops,
        [
            ("is", Some(&a_b)),
            ("is_not", Some(&void)),
            ("contains", Some(&pen)),
            ("starts_with", Some(&pen)),
            ("empty", None),
            ("not_empty", None),
            ("null", None),
            ("not_null", None),
        ]
    );
}

#[test]
fn number_conditions_use_the_number_operations() {
    let total = || fld(2);
    let got = conditions_of(vec![
        json!(["=", {}, total(), 5, 6]),
        json!(["!=", {}, total(), 5]),
        json!([">", {}, total(), 10]),
        json!([">=", {}, total(), 10.5]),
        json!(["<", {}, total(), -1]),
        json!(["<=", {}, total(), 0]),
        json!(["between", {}, total(), 1, 10]),
        json!(["is-empty", {}, total()]),
    ]);
    let shown: Vec<(String, Value)> = got
        .as_array()
        .unwrap()
        .iter()
        .map(|c| (c["op"].as_str().unwrap().to_owned(), c["values"].clone()))
        .collect();
    let expected = [
        ("eq", json!(["5", "6"])),
        ("ne", json!(["5"])),
        ("gt", json!(["10"])),
        ("gte", json!(["10.5"])),
        ("lt", json!(["-1"])),
        ("lte", json!(["0"])),
        ("between", json!(["1", "10"])),
        // A number is empty when it is NULL, as the translator writes it.
        ("null", Value::Null),
    ];
    let expected: Vec<(String, Value)> = expected
        .into_iter()
        .map(|(op, values)| (op.to_owned(), values))
        .collect();
    assert_eq!(shown, expected);
}

#[test]
fn date_conditions_take_whole_days() {
    let created = || fld(4);
    let got = conditions_of(vec![
        json!(["=", {}, created(), "2024-03-05"]),
        json!(["<", {}, created(), "2024-03-05"]),
        json!([">", {}, created(), "2024-03-05"]),
        json!(["between", {}, created(), "2024-01-01", "2024-01-31"]),
    ]);
    let shown: Vec<(&str, &Value)> = got
        .as_array()
        .unwrap()
        .iter()
        .map(|c| (c["op"].as_str().unwrap(), &c["values"]))
        .collect();
    let day = json!(["2024-03-05"]);
    let month = json!(["2024-01-01", "2024-01-31"]);
    assert_eq!(
        shown,
        [
            ("on", &day),
            ("before", &day),
            ("after", &day),
            ("between", &month)
        ]
    );
}

#[test]
fn the_last_periods_count_the_current_one_in_their_number_when_it_is_included() {
    let stage = |amount: Value, unit: &str, include: bool| json!(["time-interval", {"include-current": include}, fld(4), amount, unit]);
    let got = conditions_of(vec![
        stage(json!(-6), "day", true),
        stage(json!(-30), "day", false),
        stage(json!("current"), "month", false),
        stage(json!(-1), "quarter", true),
        stage(json!(-1), "year", false),
    ]);
    let shown: Vec<(&str, u64, bool)> = got
        .as_array()
        .unwrap()
        .iter()
        .map(|c| {
            (
                c["unit"].as_str().unwrap(),
                c["count"].as_u64().unwrap(),
                c["current"].as_bool().unwrap(),
            )
        })
        .collect();
    assert_eq!(
        shown,
        [
            ("day", 7, true),
            ("day", 30, false),
            ("month", 1, true),
            ("quarter", 2, true),
            ("year", 1, false)
        ]
    );
}

#[test]
fn and_is_flattened_and_a_calculation_is_named_and_typed() {
    let both = json!(["and", {}, ["=", {}, fld(3), "a"], ["is-null", {}, fld(6)]]);
    let net = json!(["-", {"lib/expression-name": "net"}, fld(2), fld(2)]);
    let stage = orders(json!({
        "expressions": [net],
        "filters": [both, [">", {}, ["expression", {"base-type": "type/Decimal"}, "net"], 100]],
    }));
    let got = def(stage);
    assert_eq!(got["conditions"].as_array().unwrap().len(), 3);
    assert_eq!(
        got["computed"],
        json!([{"name": "net", "expr": "`orders`.`total` - `orders`.`total`", "type": "number"}])
    );
    assert_eq!(got["conditions"][2]["column"], json!({"computed": "net"}));
}

#[test]
fn what_the_builder_cannot_write_gives_the_first_reason() {
    let reason = |filter: Value| unfit(orders(json!({"filters": [filter]})));
    let or = json!(["or", {}, ["is-null", {}, fld(6)], ["not-null", {}, fld(3)]]);
    assert_eq!(reason(or), "an OR or a NOT between conditions");
    assert_eq!(
        reason(json!(["not", {}, ["is-null", {}, fld(6)]])),
        "an OR or a NOT between conditions"
    );
    assert_eq!(
        reason(json!(["does-not-contain", {}, fld(3), "x"])),
        "a text condition the builder does not write"
    );
    assert_eq!(
        reason(json!(["ends-with", {}, fld(3), "x"])),
        "a text condition the builder does not write"
    );
    assert_eq!(
        reason(json!(["contains", {}, fld(3), "x", "y"])),
        "a text condition with several values"
    );
    assert_eq!(
        reason(json!(["!=", {}, fld(4), "2024-01-01"])),
        "a date that is not equal to a day"
    );
    assert_eq!(
        reason(json!([">=", {}, fld(4), "2024-01-01"])),
        "a date compared with the day itself included"
    );
    assert_eq!(
        reason(json!(["=", {}, fld(4), "2024-01-01 10:00:00"])),
        "a date with a time of day"
    );
    assert_eq!(
        reason(json!(["time-interval", {}, fld(4), 3, "day"])),
        "a period that has not come yet"
    );
    assert_eq!(
        reason(json!(["=", {}, fld(2), 1e30])),
        "a number the builder does not write"
    );
    assert_eq!(
        reason(json!(["=", {}, fld(5), true])),
        "a condition the builder has no operation for"
    );
}
