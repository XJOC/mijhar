//! Helpers the builder rule tests share: a valid definition to change one
//! thing in, and what `validate` says about the result.
#![allow(dead_code)]

use bi_store::builder::{BuilderDef, BuilderIssue, Rule, validate};
use serde_json::{Value, json};

/// A table alone: valid, and the base of every case below.
pub fn plain() -> Value {
    json!({
        "version": 1, "table": "orders", "joins": [], "computed": [], "conditions": [],
        "measures": [], "breakdowns": [], "columns": [], "sort": [], "limit": null
    })
}

pub fn col(table: &str, name: &str) -> Value {
    json!({ "table": table, "name": name })
}

pub fn condition(op: &str, extra: Value) -> Value {
    let mut value = json!({ "column": col("orders", "status"), "op": op });
    if let (Some(base), Some(more)) = (value.as_object_mut(), extra.as_object()) {
        base.extend(more.clone());
    }
    value
}

pub fn with_condition(condition: Value) -> Value {
    let mut value = plain();
    value["conditions"] = json!([condition]);
    value
}

/// What `validate` says. A value that does not even read as a definition
/// shows up as an issue too, so the case fails by comparison.
pub fn outcome(value: Value) -> Result<(), BuilderIssue> {
    match serde_json::from_value::<BuilderDef>(value) {
        Ok(def) => validate(&def),
        Err(err) => Err(BuilderIssue {
            path: format!("unreadable: {err}"),
            rule: Rule::BadValue,
        }),
    }
}

/// Where and why a definition is refused; `None` when it is accepted.
pub fn refused(value: Value) -> Option<(String, Rule)> {
    outcome(value).err().map(|issue| (issue.path, issue.rule))
}

pub fn at(path: &str, rule: Rule) -> Option<(String, Rule)> {
    Some((path.to_owned(), rule))
}

pub fn accepted(value: Value) {
    assert_eq!(outcome(value.clone()), Ok(()), "{value}");
}
