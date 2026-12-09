//! The definition a question gets, and why a question gets none.

use bi_store::builder::BuilderDef;
use serde_json::{Value, json};

use super::Unfit;
use crate::mbql::ParamKind;
use crate::mbql::write::testing::{fld, joined, param, run, run_params, target};

fn count() -> Value {
    json!(["count", {"lib/uuid": "c"}])
}

fn by_unit(field: i64, unit: &str) -> Value {
    let mut f = fld(field);
    f[1]["temporal-unit"] = json!(unit);
    f
}

/// The definition of a one-stage question, as the JSON the store keeps.
fn def(stage: Value) -> Value {
    let translated = run(vec![stage]).unwrap();
    serde_json::to_value(translated.definition.unwrap()).unwrap()
}

fn unfit(stage: Value) -> String {
    run(vec![stage])
        .unwrap()
        .definition
        .unwrap_err()
        .to_string()
}

fn orders(extra: Value) -> Value {
    let mut stage = json!({"source-table": 10, "fields": [fld(1)]});
    for (key, value) in extra.as_object().unwrap() {
        stage[key] = value.clone();
    }
    stage
}

fn conditions_of(filters: Vec<Value>) -> Value {
    def(orders(json!({"filters": filters})))["conditions"].clone()
}

fn column(table: &str, name: &str) -> Value {
    json!({"table": table, "name": name})
}

#[test]
fn a_summary_by_a_month_with_a_join_and_a_filter_gets_the_contract_shape() {
    let sum = json!(["sum", {"lib/uuid": "s"}, joined(31, "Items")]);
    let stage = json!({
        "source-table": 10,
        "joins": [{"alias": "Items", "strategy": "left-join", "fields": "none",
            "conditions": [["=", {}, joined(30, "Items"), fld(1)]],
            "stages": [{"lib/type": "mbql.stage/mbql", "source-table": 12}]}],
        "filters": [["=", {}, fld(3), "paid"]],
        "aggregation": [sum, count()],
        "breakout": [by_unit(4, "month")],
    });
    let expected = json!({
        "version": 1, "table": "orders",
        "joins": [{"table": "order items", "kind": "left", "from": "orders",
                   "column": "id", "ref_column": "order_id"}],
        "computed": [],
        "conditions": [{"column": column("orders", "status"), "op": "is", "values": ["paid"]}],
        "measures": [
            {"fn": "sum", "column": column("order items", "qty"), "as": "sum"},
            {"fn": "count", "as": "count"}],
        "breakdowns": [{"column": column("orders", "created_at"), "bucket": "month",
                        "as": "created_at"}],
        "columns": [],
        "sort": [{"by": {"result": "created_at"}, "dir": "asc"}],
        "limit": null
    });
    assert_eq!(def(stage), expected);
}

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
fn a_foreign_key_column_adds_one_left_join_for_all_its_uses() {
    let mut name = fld(21);
    name[1]["source-field"] = json!(8);
    let mut region = fld(22);
    region[1]["source-field"] = json!(8);
    let stage = json!({"source-table": 10, "aggregation": [count()], "breakout": [name],
                       "filters": [["=", {}, region, "north"]]});
    let got = def(stage);
    assert_eq!(
        got["joins"],
        json!([{"table": "customers", "kind": "left", "from": "orders",
                "column": "customer_id", "ref_column": "id"}])
    );
    assert_eq!(
        got["conditions"][0]["column"],
        column("customers", "region")
    );
}

#[test]
fn an_order_names_a_result_column_and_a_row_order_names_a_column() {
    let summary = json!({"source-table": 10, "aggregation": [["sum", {"lib/uuid": "s"}, fld(2)]],
        "breakout": [fld(3)], "limit": 5,
        "order-by": [["desc", {}, ["aggregation", {}, "s"]], ["asc", {}, fld(3)]]});
    let got = def(summary);
    assert_eq!(
        got["sort"],
        json!([{"by": {"result": "sum"}, "dir": "desc"},
               {"by": {"result": "status"}, "dir": "asc"}])
    );
    assert_eq!(got["limit"], json!(5));
    let rows = orders(json!({"fields": [fld(3), fld(2)], "order-by": [["desc", {}, fld(2)]]}));
    let got = def(rows);
    assert_eq!(
        got["sort"],
        json!([{"by": column("orders", "total"), "dir": "desc"}])
    );
    assert_eq!(
        got["columns"],
        json!([column("orders", "status"), column("orders", "total")])
    );
}

#[test]
fn a_dashboard_filter_becomes_a_filter_condition_on_its_column() {
    let range = param(
        "created",
        ParamKind::Range,
        target(4, json!({"base-type": "type/DateTime"}), 0),
    );
    let month = param("m", ParamKind::Month, target(4, json!({}), 0));
    let status = param("status", ParamKind::Text, target(3, json!({}), 0));
    let stage = orders(json!({"filters": [["is-null", {}, fld(6)]]}));
    let translated = run_params(vec![stage], &[range, month, status]).unwrap();
    let got = serde_json::to_value(translated.definition.unwrap()).unwrap();
    let rest: Vec<&Value> = got["conditions"]
        .as_array()
        .unwrap()
        .iter()
        .skip(1)
        .collect();
    assert_eq!(
        rest,
        [
            &json!({"column": column("orders", "created_at"), "op": "filter_range",
                    "from": "created_from", "to": "created_to"}),
            &json!({"column": column("orders", "created_at"), "op": "filter_month",
                    "filter": "m"}),
            &json!({"column": column("orders", "status"), "op": "filter", "filter": "status"}),
        ]
    );
}

#[test]
fn a_filter_through_a_foreign_key_has_no_definition() {
    let region = param(
        "region",
        ParamKind::Text,
        target(22, json!({"base-type": "type/Text", "source-field": 8}), 0),
    );
    let translated = run_params(vec![orders(json!({}))], &[region]).unwrap();
    assert!(matches!(translated.definition, Err(Unfit::Shape(why)) if why.contains("foreign key")));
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

#[test]
fn a_question_with_a_second_stage_has_no_definition() {
    let first = json!({"source-table": 10, "aggregation": [count()], "breakout": [fld(3)]});
    let count_column = json!(["field", {"base-type": "type/Integer"}, "count"]);
    let second = json!({"filters": [[">", {}, count_column, 3]]});
    let translated = run(vec![first, second]).unwrap();
    assert_eq!(
        translated.definition.unwrap_err().to_string(),
        "a question with more than one stage"
    );
}

#[test]
fn two_ways_to_one_table_or_a_join_on_two_columns_have_no_definition() {
    let join = |table: i64, alias: &str| {
        json!({"alias": alias, "strategy": "left-join", "fields": "none",
            "conditions": [["=", {}, fld(8), joined(20, alias)]],
            "stages": [{"lib/type": "mbql.stage/mbql", "source-table": table}]})
    };
    let twice = json!({"source-table": 10, "aggregation": [count()],
        "joins": [join(11, "A"), join(11, "B")]});
    assert_eq!(unfit(twice), "a table that is in the question twice");
    let mut two = join(11, "A");
    two["conditions"] = json!([
        ["=", {}, fld(8), joined(20, "A")],
        ["=", {}, fld(1), joined(20, "A")]
    ]);
    let stage = json!({"source-table": 10, "aggregation": [count()], "joins": [two]});
    assert_eq!(unfit(stage), "a join on more than one pair of columns");
}

#[test]
fn a_calculation_through_a_foreign_key_or_of_an_unknown_type_has_no_definition() {
    let mut via = fld(22);
    via[1]["source-field"] = json!(8);
    let text = json!(["coalesce", {"lib/expression-name": "r"}, via, "none"]);
    let stage = orders(json!({"expressions": [text],
        "fields": [["expression", {"base-type": "type/Text"}, "r"]]}));
    assert_eq!(
        unfit(stage),
        "a calculation on a column through a foreign key"
    );
    let case = json!(["case", {"lib/expression-name": "big"}, [[[">", {}, fld(2), 100], true]]]);
    let stage = orders(json!({"expressions": [case],
        "fields": [["expression", {"base-type": "type/Boolean"}, "big"]]}));
    assert_eq!(
        unfit(stage),
        "a calculation whose type the builder cannot name"
    );
}

#[test]
fn the_definition_must_pass_the_stores_check() {
    // A text value holding `--` in a calculation is refused by the store.
    let case = json!(["case", {"lib/expression-name": "tag"},
        [[[">", {}, fld(2), 100], "big -- yes"]], "small"]);
    let stage = orders(json!({"expressions": [case],
        "fields": [["expression", {"base-type": "type/Text"}, "tag"]]}));
    assert_eq!(
        unfit(stage),
        "the store's check refuses it: text that is not allowed"
    );
}

#[test]
fn a_definition_survives_the_store_round_trip() {
    let stage = json!({"source-table": 10, "aggregation": [count()], "breakout": [fld(3)]});
    let value = def(stage);
    let again: BuilderDef = serde_json::from_value(value.clone()).unwrap();
    assert_eq!(serde_json::to_value(again).unwrap(), value);
}
