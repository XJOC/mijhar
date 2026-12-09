//! The questions the live test runs, each with the rows worked out by hand
//! from the data in `live.rs`.

use serde_json::{Value, json};

use super::super::testing::{card, fld, joined};

pub(super) struct Case {
    pub(super) label: &'static str,
    pub(super) stages: Vec<Value>,
    pub(super) others: Vec<Value>,
    pub(super) rows: Value,
}

pub(super) fn case(label: &'static str, stage: Value, rows: Value) -> Case {
    Case {
        label,
        stages: vec![stage],
        others: Vec::new(),
        rows,
    }
}

pub(super) fn count() -> Value {
    json!(["count", {"lib/uuid": "c"}])
}

pub(super) fn on_orders(filter: Value) -> Value {
    json!({"source-table": 10, "aggregation": [count()], "filters": [filter]})
}

pub(super) fn by_unit(field: i64, unit: &str) -> Value {
    let mut f = fld(field);
    f[1]["temporal-unit"] = json!(unit);
    f
}

/// Conditions on the orders, each counting the rows worked out by hand.
pub(super) fn conditions() -> Vec<Case> {
    let eq = |name: &str, field: i64, values: &[Value]| {
        let mut clause = vec![json!(name), json!({}), fld(field)];
        clause.extend(values.iter().cloned());
        Value::Array(clause)
    };
    let counted = |label, filter, n| case(label, on_orders(filter), json!([[n]]));
    vec![
        counted("= text", eq("=", 3, &[json!("paid")]), 4),
        counted("!= keeps NULL", eq("!=", 3, &[json!("paid")]), 3),
        counted(
            "not-in keeps NULL",
            eq("not-in", 3, &[json!("paid"), json!("void")]),
            2,
        ),
        counted("= boolean", eq("=", 5, &[json!(true)]), 4),
        counted("= enum", eq("=", 9, &[json!("a")]), 3),
        counted("= with a quote", eq("=", 6, &[json!("it's")]), 1),
        counted("= with a backslash", eq("=", 6, &[json!("a\\b")]), 1),
        counted(
            "= with an injection",
            eq("=", 6, &[json!("x' OR '1'='1")]),
            0,
        ),
        counted(
            "= with a question mark and comment",
            eq("=", 6, &[json!("a? -- /* b")]),
            0,
        ),
        counted("whole day =", eq("=", 4, &[json!("2024-01-31")]), 1),
        counted("whole day >", eq(">", 4, &[json!("2024-01-31")]), 5),
        counted("whole day <=", eq("<=", 4, &[json!("2024-01-31")]), 2),
        counted(
            "whole day between",
            eq("between", 4, &[json!("2024-01-31"), json!("2024-02-01")]),
            2,
        ),
        counted("whole day !=", eq("!=", 4, &[json!("2024-01-31")]), 6),
        counted("instant >", eq(">", 4, &[json!("2024-01-31T23:59:59")]), 5),
        counted(
            "date column between",
            eq("between", 7, &[json!("2024-01-16"), json!("2024-02-01")]),
            2,
        ),
        counted(
            "numbers between",
            eq("between", 2, &[json!(5), json!(20.5)]),
            4,
        ),
        counted("is-empty", eq("is-empty", 6, &[]), 3),
        counted("not-empty", eq("not-empty", 6, &[]), 4),
        counted("contains", eq("contains", 6, &[json!("it")]), 1),
        counted(
            "does-not-contain keeps NULL",
            eq("does-not-contain", 6, &[json!("rush")]),
            6,
        ),
        counted(
            "contains case-insensitive",
            json!(["contains", {"case-sensitive": false}, fld(6), "RUSH"]),
            1,
        ),
        counted("starts-with", eq("starts-with", 6, &[json!("gift")]), 1),
        counted("ends-with", eq("ends-with", 6, &[json!("s")]), 1),
        counted(
            "contains a percent sign",
            eq("contains", 6, &[json!("%")]),
            1,
        ),
        counted(
            "contains an underscore",
            eq("contains", 6, &[json!("_")]),
            0,
        ),
        counted(
            "contains the escape character",
            eq("contains", 6, &[json!("!")]),
            0,
        ),
        counted(
            "contains a backslash",
            eq("contains", 6, &[json!("a\\b")]),
            1,
        ),
        counted(
            "starts-with a text holding a percent sign",
            eq("starts-with", 6, &[json!("gift 50%")]),
            1,
        ),
        counted(
            "ends-with a percent sign",
            eq("ends-with", 6, &[json!("0%")]),
            1,
        ),
        counted(
            "does-not-contain a percent sign keeps NULL",
            eq("does-not-contain", 6, &[json!("%")]),
            6,
        ),
        counted(
            "does-not-contain an underscore",
            eq("does-not-contain", 6, &[json!("_")]),
            7,
        ),
        counted(
            "contains case-insensitive with a percent sign",
            json!(["contains", {"case-sensitive": false}, fld(6), "GIFT 50%"]),
            1,
        ),
        counted(
            "not between",
            json!(["not", {}, eq("between", 2, &[json!(5), json!(20.5)])]),
            3,
        ),
        counted(
            "or",
            json!([
                "or",
                {},
                eq("=", 3, &[json!("void")]),
                eq("is-null", 3, &[])
            ]),
            2,
        ),
    ]
}

/// Groupings and summaries.
pub(super) fn summaries() -> Vec<Case> {
    let group = |aggregation: Vec<Value>, breakout: Vec<Value>| json!({"source-table": 10, "aggregation": aggregation, "breakout": breakout});
    let sum = |field: i64| json!(["sum", {"lib/uuid": "s"}, fld(field)]);
    vec![
        case(
            "every summary",
            json!({"source-table": 10, "aggregation": [
            sum(2), ["min", {"lib/uuid": "n"}, fld(2)], ["max", {"lib/uuid": "x"}, fld(2)],
            ["distinct", {"lib/uuid": "d"}, fld(8)], count()]}),
            json!([["146.75", "1.00", "100.00", 4, 7]]),
        ),
        case(
            "by month",
            group(vec![count()], vec![by_unit(4, "month")]),
            json!([["2024-01-01", 2], ["2024-02-01", 2], ["2024-03-01", 3]]),
        ),
        case(
            "by quarter",
            group(vec![count()], vec![by_unit(4, "quarter")]),
            json!([["2024-01-01", 7]]),
        ),
        case(
            "by year",
            group(vec![count()], vec![by_unit(4, "year")]),
            json!([["2024-01-01", 7]]),
        ),
        case(
            "by day",
            group(vec![count()], vec![by_unit(7, "day")]),
            json!([
                [null, 3],
                ["2024-01-16", 1],
                ["2024-02-01", 1],
                ["2024-02-11", 1],
                ["2024-03-06", 1]
            ]),
        ),
        case(
            "ordered by a summary",
            json!({"source-table": 10, "aggregation": [sum(2)],
            "breakout": [fld(3)], "order-by": [["desc", {}, ["aggregation", {}, "s"]]]}),
            json!([
                [null, "100.00"],
                ["paid", "38.75"],
                ["void", "5.00"],
                ["open", "3.00"]
            ]),
        ),
    ]
}

/// Calculated columns.
pub(super) fn calculated() -> Vec<Case> {
    vec![
        case(
            "a calculated column",
            json!({"source-table": 10,
            "expressions": [["case", {"lib/expression-name": "Size"}, [[[">", {}, fld(2), 50], "big"]], "small"]],
            "aggregation": [count()], "breakout": [["expression", {}, "Size"]]}),
            json!([["big", 1], ["small", 6]]),
        ),
        case(
            "arithmetic",
            json!({"source-table": 10,
            "expressions": [["*", {"lib/expression-name": "Double"}, fld(2), 2]],
            "aggregation": [["sum", {"lib/uuid": "s"}, ["expression", {}, "Double"]]]}),
            json!([["293.50"]]),
        ),
    ]
}

/// Joins, foreign keys and nested questions.
pub(super) fn joins() -> Vec<Case> {
    let join = |alias: &str, table: i64, left: Value, right: Value, strategy: &str| {
        json!({"alias": alias, "strategy": strategy, "fields": "all",
               "conditions": [["=", {}, left, right]],
               "stages": [{"lib/type": "mbql.stage/mbql", "source-table": table}]})
    };
    let mut name = fld(21);
    name[1]["source-field"] = json!(8);
    let mut region = fld(22);
    region[1]["source-field"] = json!(8);
    vec![
        case(
            "left join",
            json!({"source-table": 10, "aggregation": [count()],
            "joins": [join("C", 11, fld(8), joined(20, "C"), "left-join")],
            "breakout": [joined(22, "C")]}),
            json!([[null, 3], ["north", 2], ["south", 2]]),
        ),
        case(
            "inner join",
            json!({"source-table": 10,
            "joins": [join("I", 12, fld(1), joined(30, "I"), "inner-join")],
            "aggregation": [["sum", {"lib/uuid": "s"}, joined(31, "I")]], "breakout": [fld(3)]}),
            json!([["paid", "10"]]),
        ),
        case(
            "a join on a column and a text constant",
            json!({"source-table": 10, "aggregation": [count()], "joins": [{
                "alias": "C", "strategy": "inner-join", "fields": "all",
                "conditions": [
                    ["=", {}, fld(8), joined(20, "C")],
                    ["=", {}, ["value", {"base-type": "type/Text"}, "north"], joined(22, "C")]],
                "stages": [{"lib/type": "mbql.stage/mbql", "source-table": 11}]}]}),
            json!([[2]]),
        ),
        case(
            "a table joined to itself",
            json!({"source-table": 10, "aggregation": [count()],
            "joins": [join("orders", 10, fld(1), joined(1, "orders"), "left-join")],
            "breakout": [joined(3, "orders")]}),
            json!([[null, 1], ["open", 1], ["paid", 4], ["void", 1]]),
        ),
        case(
            "implicit join",
            json!({"source-table": 10, "aggregation": [count()], "breakout": [name]}),
            json!([[null, 2], ["Ali", 2], ["Omar", 1], ["Sara", 2]]),
        ),
        case(
            "implicit join filter",
            on_orders(json!(["=", {}, region, "north"])),
            json!([[2]]),
        ),
    ]
}

/// Keys Metabase unfolds from a JSON column.
pub(super) fn json_keys() -> Vec<Case> {
    vec![
        case(
            "a key of a JSON column",
            on_docs(json!(["=", {}, fld(51), "x"])),
            json!([[2]]),
        ),
        case(
            "a deeper key of a JSON column",
            on_docs(json!(["=", {}, fld(52), "deep"])),
            json!([[2]]),
        ),
    ]
}

fn on_docs(filter: Value) -> Value {
    json!({"source-table": 14, "aggregation": [count()], "filters": [filter]})
}

/// Questions built on other questions, and a second stage.
pub(super) fn nested() -> Vec<Case> {
    let by_status = card(
        1,
        vec![json!({"source-table": 10, "aggregation": [count()], "breakout": [fld(3)]})],
    );
    let by_name = |n: &str| json!(["field", {"base-type": "type/Integer"}, n]);
    // Orders 1 and 2 are Ali's, 3 and 5 Sara's; 4 has no customer and 6 and
    // 7 have one that is not in `customers`.
    let listed = card(
        2,
        vec![json!({"source-table": 10, "fields": [fld(1), fld(8)]})],
    );
    let with_customers = json!({"source-card": 2, "joins": [{
        "alias": "Customers", "strategy": "left-join", "fields": "all",
        "conditions": [["=", {}, by_name("customer_id"), joined(20, "Customers")]],
        "stages": [{"lib/type": "mbql.stage/mbql", "source-table": 11}]}]});
    let by_customer = |column: &str, value: &str| {
        let text = json!(["field", {"base-type": "type/Text"}, column]);
        let filter = json!(["=", {}, text, value]);
        json!({"filters": [filter], "aggregation": [count()]})
    };
    vec![
        Case {
            label: "rows with a join's columns, found by name in the next stage",
            stages: vec![
                with_customers.clone(),
                by_customer("Customers__name", "Ali"),
            ],
            others: vec![listed.clone()],
            rows: json!([[2]]),
        },
        Case {
            label: "the same on a column of the join that is null for some rows",
            stages: vec![with_customers, by_customer("Customers__region", "south")],
            others: vec![listed],
            rows: json!([[2]]),
        },
        Case {
            label: "a question on a question",
            stages: vec![json!({"source-card": 1, "filters": [[">", {}, by_name("count"), 1]]})],
            others: vec![by_status],
            rows: json!([["paid", 4]]),
        },
        Case {
            label: "a second stage",
            stages: vec![
                json!({"source-table": 10, "aggregation": [count()], "breakout": [fld(3)]}),
                json!({"filters": [[">", {}, by_name("count"), 1]], "aggregation": [count()]}),
            ],
            others: Vec::new(),
            rows: json!([[1]]),
        },
    ]
}
