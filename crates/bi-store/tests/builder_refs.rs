//! What `builder::validate` checks between the parts of a definition: every
//! reference points at something inside it.

mod builder_common;

use bi_store::builder::Rule;
use builder_common::{accepted, at, col, condition, plain, refused, with_condition};
use serde_json::{Value, json};

fn join(table: &str, from: &str) -> Value {
    json!({ "table": table, "kind": "inner", "from": from, "column": "a", "ref_column": "b" })
}

fn set(key: &str, list: Value) -> Value {
    let mut value = plain();
    value[key] = list;
    value
}

#[test]
fn a_table_appears_once_in_the_question() {
    accepted(set(
        "joins",
        json!([join("customers", "orders"), join("regions", "customers")]),
    ));
    assert_eq!(
        refused(set("joins", json!([join("orders", "orders")]))),
        at("joins[0].table", Rule::Duplicate)
    );
    assert_eq!(
        refused(set(
            "joins",
            json!([join("customers", "orders"), join("customers", "orders")])
        )),
        at("joins[1].table", Rule::Duplicate)
    );
}

#[test]
fn a_join_starts_from_the_base_table_or_a_join_before_it() {
    accepted(set(
        "joins",
        json!([join("a", "orders"), join("b", "a"), join("c", "b")]),
    ));
    assert_eq!(
        refused(set("joins", json!([join("a", "ghost")]))),
        at("joins[0].from", Rule::UnknownRef)
    );
    // A table is not joined to itself, nor to one joined later.
    assert_eq!(
        refused(set("joins", json!([join("a", "a")]))),
        at("joins[0].from", Rule::UnknownRef)
    );
    assert_eq!(
        refused(set("joins", json!([join("a", "b"), join("b", "orders")]))),
        at("joins[0].from", Rule::UnknownRef)
    );
}

fn on_column(reference: Value) -> Value {
    with_condition(json!({ "column": reference, "op": "null" }))
}

#[test]
fn a_column_belongs_to_a_table_of_the_question() {
    let mut value = on_column(col("customers", "city"));
    value["joins"] = json!([join("customers", "orders")]);
    accepted(value);
    accepted(on_column(col("orders", "status")));
    assert_eq!(
        refused(on_column(col("customers", "city"))),
        at("conditions[0].column", Rule::UnknownRef)
    );
}

#[test]
fn a_computed_column_is_named_once_and_its_reference_names_one_that_exists() {
    let net = json!({ "name": "net", "expr": "1", "type": "number" });
    let mut value = on_column(json!({ "computed": "net" }));
    value["computed"] = json!([net]);
    accepted(value);
    assert_eq!(
        refused(on_column(json!({ "computed": "net" }))),
        at("conditions[0].column", Rule::UnknownRef)
    );
    assert_eq!(
        refused(set("computed", json!([net, net]))),
        at("computed[1].name", Rule::Duplicate)
    );
}

#[test]
fn every_place_a_column_is_written_is_checked() {
    let ghost = col("ghost", "x");
    let mut value = plain();
    value["measures"] = json!([{ "fn": "sum", "column": ghost, "as": "m" }]);
    assert_eq!(refused(value), at("measures[0].column", Rule::UnknownRef));
    let mut value = plain();
    value["breakdowns"] = json!([{ "column": ghost, "bucket": null, "as": "b" }]);
    assert_eq!(refused(value), at("breakdowns[0].column", Rule::UnknownRef));
    assert_eq!(
        refused(set("columns", json!([ghost]))),
        at("columns[0]", Rule::UnknownRef)
    );
    let value = set("sort", json!([{ "by": ghost, "dir": "asc" }]));
    assert_eq!(refused(value), at("sort[0].by", Rule::UnknownRef));
    let mut value = plain();
    value["measures"] = json!([{ "fn": "sum", "column": { "computed": "none" }, "as": "m" }]);
    assert_eq!(refused(value), at("measures[0].column", Rule::UnknownRef));
}

#[test]
fn count_has_no_column_and_every_other_function_has_one() {
    let measure = |body: Value| set("measures", json!([body]));
    accepted(measure(json!({ "fn": "count", "as": "n" })));
    assert_eq!(
        refused(measure(
            json!({ "fn": "count", "column": col("orders", "id"), "as": "n" })
        )),
        at("measures[0].column", Rule::NotAllowed)
    );
    for func in ["distinct", "sum", "avg", "min", "max"] {
        accepted(measure(
            json!({ "fn": func, "column": col("orders", "total"), "as": "n" }),
        ));
        assert_eq!(
            refused(measure(json!({ "fn": func, "as": "n" }))),
            at("measures[0].column", Rule::Missing),
            "{func}"
        );
    }
}

#[test]
fn a_result_name_is_used_once_across_measures_and_breakdowns() {
    let breakdown =
        |name: &str| json!({ "column": col("orders", "a"), "bucket": "day", "as": name });
    let measure = |name: &str| json!({ "fn": "count", "as": name });
    let mut value = plain();
    value["breakdowns"] = json!([breakdown("a"), breakdown("b")]);
    value["measures"] = json!([measure("c"), measure("d")]);
    accepted(value);

    let mut value = plain();
    value["measures"] = json!([measure("n"), measure("n")]);
    assert_eq!(refused(value), at("measures[1].as", Rule::Duplicate));
    let mut value = plain();
    value["breakdowns"] = json!([breakdown("n"), breakdown("n")]);
    assert_eq!(refused(value), at("breakdowns[1].as", Rule::Duplicate));
    let mut value = plain();
    value["breakdowns"] = json!([breakdown("n")]);
    value["measures"] = json!([measure("n")]);
    assert_eq!(refused(value), at("measures[0].as", Rule::Duplicate));
}

#[test]
fn row_columns_are_empty_when_there_is_a_summary() {
    accepted(set(
        "columns",
        json!([col("orders", "id"), col("orders", "total")]),
    ));
    let mut value = set("columns", json!([col("orders", "id")]));
    value["measures"] = json!([{ "fn": "count", "as": "n" }]);
    assert_eq!(refused(value), at("columns", Rule::NotAllowed));
    let mut value = set("columns", json!([col("orders", "id")]));
    value["breakdowns"] = json!([{ "column": col("orders", "id"), "bucket": null, "as": "id" }]);
    assert_eq!(refused(value), at("columns", Rule::NotAllowed));
}

#[test]
fn a_sort_names_a_result_of_the_summary_or_a_column_of_the_question() {
    let mut summary = plain();
    summary["measures"] = json!([{ "fn": "count", "as": "n" }]);
    summary["sort"] = json!([{ "by": { "result": "n" }, "dir": "desc" }]);
    accepted(summary.clone());
    summary["sort"] = json!([{ "by": { "result": "m" }, "dir": "desc" }]);
    assert_eq!(refused(summary), at("sort[0].by", Rule::UnknownRef));

    // Without a summary there is no result to name.
    let value = set("sort", json!([{ "by": { "result": "n" }, "dir": "asc" }]));
    assert_eq!(refused(value), at("sort[0].by", Rule::UnknownRef));
    accepted(set(
        "sort",
        json!([{ "by": col("orders", "id"), "dir": "asc" }]),
    ));
    accepted(set(
        "sort",
        json!([{ "by": col("orders", "id"), "dir": "asc" }, { "by": col("orders", "total"), "dir": "desc" }]),
    ));
}

#[test]
fn a_summary_sorts_by_its_results_and_never_by_a_plain_column() {
    // MySQL refuses a column under GROUP BY that the GROUP BY does not hold
    // (ERROR 1055), and a bucketed breakdown never holds the bare column, so
    // the contract allows a column sort only without a summary.
    let status = json!({ "column": col("orders", "status"), "bucket": null, "as": "status" });
    let month = json!({ "column": col("orders", "at"), "bucket": "month", "as": "month" });
    let count = json!({ "fn": "count", "as": "n" });
    let summaries = [
        (json!([]), json!([count])),
        (json!([status]), json!([count])),
        (json!([month]), json!([])),
        (json!([status, month]), json!([count])),
    ];
    let mut value = plain();
    value["computed"] = json!([{ "name": "double", "expr": "total * 2", "type": "number" }]);
    for (breakdowns, measures) in summaries {
        value["breakdowns"] = breakdowns;
        value["measures"] = measures;
        for by in [
            col("orders", "at"),
            col("orders", "status"),
            json!({ "computed": "double" }),
        ] {
            value["sort"] = json!([{ "by": by, "dir": "asc" }]);
            assert_eq!(
                refused(value.clone()),
                at("sort[0].by", Rule::NotAllowed),
                "{value}"
            );
        }
    }

    // A sort by a result beside it does not let it through.
    let mut value = plain();
    value["breakdowns"] = json!([month]);
    value["measures"] = json!([count]);
    value["sort"] = json!([
        { "by": { "result": "month" }, "dir": "asc" },
        { "by": col("orders", "at"), "dir": "asc" }
    ]);
    assert_eq!(refused(value.clone()), at("sort[1].by", Rule::NotAllowed));
    value["sort"] = json!([
        { "by": { "result": "month" }, "dir": "asc" },
        { "by": { "result": "n" }, "dir": "desc" }
    ]);
    accepted(value);
}

#[test]
fn a_condition_filter_name_is_not_looked_up_in_the_dashboard() {
    accepted(with_condition(condition(
        "filter",
        json!({ "filter": "no such filter on any dashboard" }),
    )));
}

#[test]
fn join_keys_share_the_same_tables_and_have_bounded_unique_pairs() {
    let mut def = set("joins", json!([join("customers", "orders")]));
    let pair = json!({"column":"shop","ref_column":"store"});
    def["joins"][0]["and"] = json!([pair]);
    accepted(def.clone());
    def["joins"][0]["and"] = json!([pair, pair]);
    assert_eq!(refused(def.clone()), at("joins[0].and[1]", Rule::Duplicate));
    def["joins"][0]["and"] = json!(vec![pair; 10]);
    assert_eq!(refused(def), at("joins[0].and", Rule::TooMany));
}

#[test]
fn two_keys_on_the_same_joined_table() {
    let value = set(
        "joins",
        json!([{
            "table": "customers", "kind": "left", "from": "orders",
            "column": "customer_id", "ref_column": "id",
            "and": [{"column": "shop", "ref_column": "store"}]
        }]),
    );
    let def = serde_json::from_value(value).unwrap();
    let sql = bi_store::builder::generate_sql(&def).unwrap();
    assert_eq!(
        sql,
        "SELECT `orders`.*\nFROM `orders`\nLEFT JOIN `customers` ON `customers`.`id` = `orders`.`customer_id` AND `customers`.`store` = `orders`.`shop`"
    );
}
