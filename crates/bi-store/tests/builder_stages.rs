mod builder_common;

use bi_store::builder::{Rule, generate_sql};
use builder_common::{at, col, plain, refused};
use serde_json::json;

#[test]
fn alternatives_keep_date_bounds_together_and_filters_mandatory() {
    let mut value = plain();
    value["conditions"] = json!([
        {"column":col("orders","created_at"), "op":"on", "values":["2026-01-01"]},
        {"column":col("orders","status"), "op":"is", "values":["paid"]},
        {"column":col("orders","city"), "op":"filter", "filter":"city"},
        {"column":col("orders","id"), "op":"gt", "values":["10"]}
    ]);
    value["any_of"] = json!(4);
    assert_eq!(refused(value.clone()), at("any_of", Rule::BadCount));
    value["any_of"] = json!(2);
    let text = generate_sql(&serde_json::from_value(value).unwrap()).unwrap();
    assert!(
        text.contains("WHERE ((`orders`.`created_at` >= '2026-01-01' AND `orders`.`created_at` < ")
    );
    assert!(text.contains(
        ") OR (`orders`.`status` = 'paid'))\n  AND (`orders`.`id` > 10)\n  [[AND `orders`.`city`"
    ));
}

#[test]
fn each_join_operator_compares_the_displayed_left_field_to_the_right() {
    let mut value = plain();
    value["joins"] = json!([{
        "table":"bands","from":"orders","kind":"right_outer","column":"total","ref_column":"low","comparison":"gte",
        "and":[{"column":"total","ref_column":"high","comparison":"lt"}]
    }]);
    assert!(generate_sql(&serde_json::from_value(value).unwrap()).unwrap().ends_with("RIGHT OUTER JOIN `bands` ON `orders`.`total` >= `bands`.`low` AND `orders`.`total` < `bands`.`high`"));
}

#[test]
fn cumulative_results_can_be_queried_as_a_source() {
    let mut inner = plain();
    inner["measures"] = json!([{"fn":"count","as":"n"},{"fn":"stddev","column":col("orders","total"),"as":"spread"}]);
    inner["running"] = json!(true);
    assert_eq!(refused(inner.clone()), at("running", Rule::NotAllowed));
    inner["breakdowns"] = json!([{"column":col("orders","total"),"bucket":null,"as":"low"}]);
    inner["bin_width"] = json!(0);
    assert_eq!(refused(inner.clone()), at("bin_width", Rule::BadValue));
    inner["bin_width"] = json!(10);
    let mut outer = plain();
    outer["source"] = inner;
    outer["table"] = json!("step_1");
    outer["limit"] = json!(5);
    let text = generate_sql(&serde_json::from_value(outer).unwrap()).unwrap();
    assert!(text.starts_with(
        "SELECT `step_1`.*\nFROM (\n  SELECT FLOOR(`orders`.`total` / 10) * 10 AS `low`,"
    ));
    assert!(text.contains("SUM(COUNT(*)) OVER (ORDER BY FLOOR(`orders`.`total` / 10) * 10 ASC ROWS UNBOUNDED PRECEDING)"));
    assert!(text.contains("STDDEV(`orders`.`total`)"));
    assert!(text.ends_with(") AS `step_1`\nLIMIT 5"));
}

#[test]
fn a_source_is_checked_and_cannot_grow_past_four_nested_queries() {
    let mut value = plain();
    value["source"] = plain();
    value["source"]["limit"] = json!(0);
    assert_eq!(refused(value), at("source.limit", Rule::BadValue));
    let mut value = plain();
    for _ in 0..5 {
        let mut outer = plain();
        outer["source"] = value;
        value = outer;
    }
    assert_eq!(refused(value), at("source", Rule::TooMany));
}
