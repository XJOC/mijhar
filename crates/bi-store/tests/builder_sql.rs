//! The server's generator against `cases.json`, the file the browser's
//! generator is tested with: the two must write the same text.

mod builder_common;

use bi_store::builder::{BuilderDef, Rule, generate_sql};
use builder_common::{col, condition, plain, with_condition};
use serde_json::{Value, json};

const CASES: &str = include_str!("../../../frontend/src/features/builder/cases.json");

/// Why the generator refuses a definition; `None` when it writes SQL for it,
/// or when the value does not even read as one.
fn refused(value: Value) -> Option<Rule> {
    let def: BuilderDef = serde_json::from_value(value).ok()?;
    generate_sql(&def).err().map(|issue| issue.rule)
}

#[test]
fn every_case_generates_the_text_the_browser_writes() {
    let cases: Vec<Value> = serde_json::from_str(CASES).unwrap();
    // Every case in the file is compared below; the floor catches a file that
    // lost some.
    assert!(cases.len() >= 73, "the file shrank to {}", cases.len());
    let mut wrong = Vec::new();
    for case in &cases {
        let name = case["name"].as_str().unwrap();
        let expected = case["sql"].as_str().unwrap();
        let def: BuilderDef = serde_json::from_value(case["def"].clone()).unwrap();
        let sql = generate_sql(&def).unwrap_or_else(|issue| panic!("{name}: {issue}"));
        if sql != expected {
            wrong.push(format!("{name}\n--- expected\n{expected}\n--- got\n{sql}"));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n\n"));
}

#[test]
fn a_definition_the_rules_refuse_gets_no_sql() {
    let injected = condition("eq", json!({ "values": ["1 OR 1=1"] }));
    assert_eq!(refused(with_condition(injected)), Some(Rule::BadValue));

    let escaped = condition("is", json!({ "values": ["a\\"] }));
    assert_eq!(refused(with_condition(escaped)), Some(Rule::ForbiddenText));

    let mut quoted_name = plain();
    quoted_name["table"] = json!("orders` WHERE `1");
    assert_eq!(refused(quoted_name), Some(Rule::ForbiddenText));

    let mut expression = plain();
    expression["computed"] =
        json!([{ "name": "n", "expr": "(SELECT secret FROM t)", "type": "text" }]);
    expression["columns"] = json!([{ "computed": "n" }]);
    assert_eq!(refused(expression), Some(Rule::ForbiddenText));

    let mut missing = plain();
    missing["conditions"] = json!([{ "column": col("orders", "at"), "op": "last" }]);
    assert_eq!(refused(missing), Some(Rule::Missing));
}

/// MySQL refuses `ORDER BY` on a column the `GROUP BY` does not hold
/// (ERROR 1055 under `ONLY_FULL_GROUP_BY`), so a summary sorted by a plain
/// column gets no SQL rather than SQL that fails when the card runs.
#[test]
fn a_summary_sorted_by_a_plain_column_gets_no_sql() {
    let mut grouped = plain();
    grouped["breakdowns"] =
        json!([{ "column": col("orders", "at"), "bucket": "month", "as": "month" }]);
    grouped["measures"] = json!([{ "fn": "count", "as": "n" }]);
    grouped["sort"] = json!([{ "by": col("orders", "at"), "dir": "asc" }]);
    assert_eq!(refused(grouped.clone()), Some(Rule::NotAllowed));

    grouped["sort"] = json!([{ "by": { "result": "month" }, "dir": "asc" }]);
    let def: BuilderDef = serde_json::from_value(grouped).unwrap();
    let sql = generate_sql(&def).unwrap();
    assert!(sql.ends_with("\nORDER BY `month` ASC"), "{sql}");
}
