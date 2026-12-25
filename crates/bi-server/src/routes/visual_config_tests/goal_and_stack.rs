//! The goal line of a chart, the second dimension that splits it into series,
//! and the stacking of its series.

use axum::http::StatusCode;
use serde_json::json;

use super::{CHARTS, card, only_in, seed, status};
use crate::test_support;

#[tokio::test]
async fn a_goal_is_required_in_progress_and_a_fixed_one_is_a_line_on_a_chart() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    let fixed = json!({ "value": "500000" });
    let allowed = ["progress", "bar", "line", "area", "combo"];
    only_in(&state, &cookie, dashboard, "goal", fixed, &allowed).await;
    let column = json!({ "column": "monthly_target" });
    only_in(&state, &cookie, dashboard, "goal", column, &["progress"]).await;

    let mut without = card(dashboard, "progress", json!({}));
    without["visual_config"]
        .as_object_mut()
        .unwrap()
        .remove("goal");
    assert_eq!(
        status(&state, &cookie, without).await,
        StatusCode::UNPROCESSABLE_ENTITY
    );
}

#[tokio::test]
async fn stacking_is_for_two_columns_of_a_bar_area_or_combo() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    let refused = StatusCode::UNPROCESSABLE_ENTITY;
    let three = json!(["total", "rate", "count"]);
    for stack in ["stacked", "percent"] {
        // The combo of `card` draws `rate` as a line, so one column is left.
        let allowed = ["bar", "area"];
        only_in(&state, &cookie, dashboard, "stack", json!(stack), &allowed).await;
        let combo = card(dashboard, "combo", json!({ "y": three, "stack": stack }));
        assert_eq!(status(&state, &cookie, combo).await, StatusCode::CREATED);
        for chart_type in ["bar", "area"] {
            let one = json!({ "y": ["total"], "stack": stack });
            let body = card(dashboard, chart_type, one);
            assert_eq!(status(&state, &cookie, body).await, refused);
        }
    }
    let body = card(dashboard, "bar", json!({ "stack": "normalized" }));
    assert_eq!(status(&state, &cookie, body).await, refused);
}

#[tokio::test]
async fn a_second_dimension_splits_one_column_of_a_bar_line_or_area() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    let refused = StatusCode::UNPROCESSABLE_ENTITY;
    let split = json!({ "y": ["total"], "col_col": "status" });
    for chart_type in CHARTS {
        let expected = match chart_type {
            "bar" | "line" | "area" => StatusCode::CREATED,
            _ => refused,
        };
        let body = card(dashboard, chart_type, split.clone());
        assert_eq!(
            status(&state, &cookie, body).await,
            expected,
            "{chart_type}"
        );
    }
    for (chart_type, stack, expected) in [
        ("bar", "stacked", StatusCode::CREATED),
        ("area", "percent", StatusCode::CREATED),
        ("line", "stacked", refused),
    ] {
        let mut stacked = split.clone();
        stacked["stack"] = json!(stack);
        let body = card(dashboard, chart_type, stacked);
        let got = status(&state, &cookie, body).await;
        assert_eq!(got, expected, "{chart_type} {stack}");
    }
    let two = json!({ "col_col": "status" });
    let body = card(dashboard, "bar", two);
    assert_eq!(status(&state, &cookie, body).await, refused);
}

#[tokio::test]
async fn a_goal_value_is_a_decimal_above_zero_and_a_column_is_named() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    let good = [
        json!({ "value": "0.5" }),
        json!({ "value": "500000.25" }),
        json!({ "value": "0001" }),
        json!({ "value": "10000000000000000000000000000.000000001" }),
    ];
    let bad = [
        json!({ "value": "0" }),
        json!({ "value": "0.00" }),
        json!({ "value": "-5" }),
        json!({ "value": "" }),
        json!({ "value": " 5" }),
        json!({ "value": "5." }),
        json!({ "value": ".5" }),
        json!({ "value": "1e3" }),
        json!({ "value": "abc" }),
        json!({ "value": "5,5" }),
        json!({ "value": "٥" }),
        json!({ "value": 5 }),
        json!({ "column": "" }),
        json!({ "column": "  " }),
        json!({ "value": "5", "column": "target" }),
        json!({}),
        json!({ "value": "5", "unit": "sar" }),
    ];
    for (goal, expected) in good.into_iter().map(|g| (g, StatusCode::CREATED)).chain(
        bad.into_iter()
            .map(|g| (g, StatusCode::UNPROCESSABLE_ENTITY)),
    ) {
        let body = card(dashboard, "progress", json!({ "goal": goal.clone() }));
        assert_eq!(status(&state, &cookie, body).await, expected, "{goal}");
    }
}
