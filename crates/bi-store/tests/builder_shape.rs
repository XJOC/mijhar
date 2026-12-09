//! What a stored builder definition reads and writes as. The browser's own
//! types (`frontend/src/api/builder.ts`) produce this JSON, and `cases.json`
//! is the file both sides test against.

use bi_store::builder::{BuilderDef, validate};
use serde_json::{Value, json};

const CASES: &str = include_str!("../../../frontend/src/features/builder/cases.json");

/// The contract's example (PROJECT_PLAN section 8).
fn example() -> Value {
    json!({
        "version": 1,
        "table": "orders",
        "joins": [{ "table": "customers", "kind": "left", "from": "orders", "column": "customer_id", "ref_column": "id" }],
        "computed": [{ "name": "net", "expr": "`orders`.`total` - `orders`.`discount`", "type": "number" }],
        "conditions": [
            { "column": { "table": "orders", "name": "status" }, "op": "is", "values": ["completed"] },
            { "column": { "table": "orders", "name": "created_at" }, "op": "last", "unit": "month", "count": 12, "current": true },
            { "column": { "table": "customers", "name": "city" }, "op": "filter", "filter": "city" }
        ],
        "measures": [
            { "fn": "sum", "column": { "computed": "net" }, "as": "revenue" },
            { "fn": "count", "as": "orders_count" }
        ],
        "breakdowns": [{ "column": { "table": "orders", "name": "created_at" }, "bucket": "month", "as": "month" }],
        "columns": [],
        "sort": [{ "by": { "result": "month" }, "dir": "asc" }],
        "limit": null
    })
}

#[test]
fn every_case_the_browser_generates_from_is_a_valid_definition_and_reads_back_as_sent() {
    let cases: Vec<Value> = serde_json::from_str(CASES).unwrap();
    assert!(cases.len() > 50, "the file shrank to {}", cases.len());
    for case in cases {
        let name = case["name"].as_str().unwrap().to_owned();
        let sent = case["def"].clone();
        let def: BuilderDef =
            serde_json::from_value(sent.clone()).unwrap_or_else(|err| panic!("{name}: {err}"));
        assert_eq!(validate(&def), Ok(()), "{name}");
        assert_eq!(serde_json::to_value(&def).unwrap(), sent, "{name}");
    }
}

#[test]
fn the_contract_example_round_trips() {
    let def: BuilderDef = serde_json::from_value(example()).unwrap();
    assert_eq!(validate(&def), Ok(()));
    let text = serde_json::to_string(&def).unwrap();
    assert_eq!(serde_json::from_str::<Value>(&text).unwrap(), example());
    assert_eq!(serde_json::from_str::<BuilderDef>(&text).unwrap(), def);
}

fn refuses(patch: impl FnOnce(&mut Value)) -> bool {
    let mut value = example();
    patch(&mut value);
    serde_json::from_value::<BuilderDef>(value).is_err()
}

#[test]
fn a_field_the_shape_does_not_have_is_refused_at_every_level() {
    assert!(refuses(|v| v["extra"] = json!(1)));
    assert!(refuses(|v| v["joins"][0]["extra"] = json!(1)));
    assert!(refuses(|v| v["computed"][0]["extra"] = json!(1)));
    assert!(refuses(|v| v["conditions"][0]["extra"] = json!(1)));
    assert!(refuses(|v| v["conditions"][0]["column"]["extra"] = json!(1)));
    assert!(refuses(|v| v["measures"][0]["extra"] = json!(1)));
    assert!(refuses(|v| v["measures"][0]["column"]["extra"] = json!(1)));
    assert!(refuses(|v| v["breakdowns"][0]["extra"] = json!(1)));
    assert!(refuses(|v| v["sort"][0]["extra"] = json!(1)));
    assert!(refuses(|v| v["sort"][0]["by"]["extra"] = json!(1)));
}

#[test]
fn a_reference_that_is_both_a_column_and_a_computed_one_is_refused() {
    assert!(refuses(|v| {
        v["conditions"][0]["column"] =
            json!({ "table": "orders", "name": "status", "computed": "net" });
    }));
    assert!(refuses(
        |v| v["conditions"][0]["column"] = json!({ "table": "orders" })
    ));
    assert!(refuses(|v| v["conditions"][0]["column"] = json!({})));
}

#[test]
fn a_value_outside_its_enum_or_type_is_refused() {
    assert!(refuses(|v| v["joins"][0]["kind"] = json!("right")));
    assert!(refuses(|v| v["computed"][0]["type"] = json!("boolean")));
    assert!(refuses(|v| v["conditions"][0]["op"] = json!("matches")));
    assert!(refuses(|v| v["conditions"][1]["unit"] = json!("week")));
    assert!(refuses(|v| v["conditions"][1]["count"] = json!(-1)));
    assert!(refuses(|v| v["conditions"][1]["count"] = json!(1.5)));
    assert!(refuses(|v| v["conditions"][1]["current"] = json!("yes")));
    assert!(refuses(|v| v["conditions"][0]["values"] = json!([1])));
    assert!(refuses(|v| v["measures"][0]["fn"] = json!("median")));
    assert!(refuses(|v| v["breakdowns"][0]["bucket"] = json!("hour")));
    assert!(refuses(|v| v["sort"][0]["dir"] = json!("up")));
    assert!(refuses(|v| v["limit"] = json!(-1)));
    assert!(refuses(|v| v["limit"] = json!(1.5)));
    assert!(refuses(|v| v["limit"] = json!("10")));
    assert!(refuses(|v| v["version"] = json!("1")));
}

#[test]
fn a_missing_required_field_is_refused() {
    for key in [
        "version",
        "table",
        "joins",
        "computed",
        "conditions",
        "measures",
        "breakdowns",
        "columns",
        "sort",
    ] {
        assert!(
            refuses(|v| {
                v.as_object_mut().unwrap().remove(key);
            }),
            "{key}"
        );
    }
    assert!(refuses(|v| {
        v["joins"][0].as_object_mut().unwrap().remove("kind");
    }));
    assert!(refuses(|v| {
        v["measures"][0].as_object_mut().unwrap().remove("as");
    }));
    assert!(refuses(|v| {
        v["conditions"][0].as_object_mut().unwrap().remove("op");
    }));
}

#[test]
fn a_null_limit_and_a_null_bucket_are_what_the_browser_sends() {
    let mut value = example();
    value["breakdowns"][0]["bucket"] = Value::Null;
    value["limit"] = json!(5);
    let def: BuilderDef = serde_json::from_value(value.clone()).unwrap();
    assert_eq!(serde_json::to_value(&def).unwrap(), value);
}

#[test]
fn a_date_range_side_sent_as_null_reads_as_absent() {
    let mut value = example();
    value["conditions"][2] = json!({
        "column": { "table": "orders", "name": "created_at" },
        "op": "filter_range", "from": "start", "to": null
    });
    let def: BuilderDef = serde_json::from_value(value).unwrap();
    assert_eq!(validate(&def), Ok(()));
}
