//! Questions built on other questions, with the rows worked out by hand.

use serde_json::json;

use super::super::testing::{card, fld, joined};
use super::cases::{Case, count};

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
