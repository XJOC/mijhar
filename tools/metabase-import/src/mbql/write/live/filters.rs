//! Dashboard filters mapped to the orders' columns, filled and left empty.

use bi_engine::executor::{Format, Query, Status, execute};
use bi_engine::limits::QueryLimiter;
use bi_engine::source::Sources;
use bi_engine::template::{VarKind, Variable};
use bi_store::json_fields::FilterKind;
use serde_json::{Value, json};

use super::super::testing::{fld, param, run_params, target};
use super::project;
use crate::mbql::{ParamKind, Translated};

/// A variable's name and the values it is given.
type Given<'a> = &'a [(&'a str, &'a [&'a str])];

pub(super) async fn run() {
    let stage = json!({"source-table": 10, "fields": [fld(1)], "order-by": [["asc", {}, fld(1)]]});
    let params = [
        param("created", ParamKind::Range, target(4, json!({}), 0)),
        param(
            "region",
            ParamKind::Text,
            target(22, json!({"source-field": 8}), 0),
        ),
    ];
    let translated = run_params(vec![stage], &params).unwrap();
    let cases: [(&str, Given<'_>, Value); 5] = [
        (
            "nothing filled",
            &[],
            json!([[1], [2], [3], [4], [5], [6], [7]]),
        ),
        (
            "from a day",
            &[("created_from", &["2024-02-01"])],
            json!([[3], [4], [5], [6], [7]]),
        ),
        (
            "both ends",
            &[
                ("created_from", &["2024-01-31"]),
                ("created_to", &["2024-02-01"]),
            ],
            json!([[2], [3]]),
        ),
        (
            "through the foreign key",
            &[("region", &["north"])],
            json!([[1], [2]]),
        ),
        (
            "both filters",
            &[
                ("region", &["south", "north"]),
                ("created_from", &["2024-03-01"]),
            ],
            json!([[5]]),
        ),
    ];
    for (label, given, expected) in cases {
        let rows = rows_with(&translated, given).await;
        assert_eq!(rows, expected, "{label}\n{}", translated.sql);
    }
}

async fn rows_with(translated: &Translated, given: Given<'_>) -> Value {
    let values: Vec<Vec<String>> = translated
        .variables
        .iter()
        .map(|v| {
            let found = given.iter().find(|(name, _)| *name == v.name);
            found.map_or(Vec::new(), |(_, vs)| {
                vs.iter().map(|s| (*s).to_owned()).collect()
            })
        })
        .collect();
    let vars: Vec<Variable<'_>> = translated
        .variables
        .iter()
        .zip(&values)
        .map(|(v, values)| Variable {
            name: &v.name,
            kind: match v.kind {
                FilterKind::Text => VarKind::Text,
                FilterKind::Number => VarKind::Number,
                FilterKind::Date => VarKind::Date,
            },
            multiple: v.multiple,
            values,
        })
        .collect();
    let query = Query {
        sql: &translated.sql,
        vars: &vars,
        format: Format::Json,
    };
    let execution = execute(&Sources::new(), &QueryLimiter::new(4), &project(), &query).await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    let bytes = execution
        .output
        .map(|o| o.chunks.concat())
        .unwrap_or_default();
    let body: Value = serde_json::from_slice(&bytes).unwrap();
    body["rows"].clone()
}
