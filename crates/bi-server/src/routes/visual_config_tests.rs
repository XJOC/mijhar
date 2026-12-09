//! The `visual_config` settings only some chart types read: each one is
//! accepted in its own types and refused in the others, and the ones a type
//! needs must be there and well formed.

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, call, fixtures, signed_in};

const URI: &str = "/api/v1/admin/widgets";

/// Every type that is a chart, which is every type but text and heading.
const CHARTS: [&str; 11] = [
    "kpi", "line", "bar", "area", "pie", "table", "hbar", "combo", "funnel", "gauge", "progress",
];

/// The one database each test creates first, which its cards read.
const DATABASE: i64 = 1;

/// An admin session and a dashboard. Returns the cookie and the dashboard id.
async fn seed(state: &AppState) -> (String, i64) {
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    fixtures::project(&state.pool, "sales", true).await;
    let folder = fixtures::folder(&state.pool, "Main", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
    (cookie, dashboard.id)
}

/// The settings a type cannot be saved without, and nothing else.
fn required(chart_type: &str) -> Value {
    match chart_type {
        "progress" => json!({ "goal": { "value": "100" } }),
        "gauge" => json!({ "range": { "min": "0", "max": "100", "cuts": ["60", "80"] } }),
        "combo" => json!({ "lines": ["rate"] }),
        _ => json!({}),
    }
}

/// A card of `chart_type` whose `visual_config` is the axes, what the type
/// requires, and then `extra` laid over them.
fn card(dashboard_id: i64, chart_type: &str, extra: Value) -> Value {
    let mut config = json!({ "x": "day", "y": ["total", "rate"] });
    for settings in [required(chart_type), extra] {
        for (key, value) in settings.as_object().unwrap() {
            config[key] = value.clone();
        }
    }
    json!({
        "dashboard_id": dashboard_id, "title": "Card", "chart_type": chart_type,
        "sql_query": "SELECT 1", "visual_config": config, "position": 0, "width": 2, "height": 2,
        "project_id": DATABASE
    })
}

async fn status(state: &AppState, cookie: &str, body: Value) -> StatusCode {
    let sent = call(state, Method::POST, URI, cookie, Some(body))
        .await
        .unwrap();
    if sent.status == StatusCode::UNPROCESSABLE_ENTITY {
        assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    }
    sent.status
}

/// Every chart type with `setting` set to `value`: created in `allowed`, invalid in the rest.
async fn only_in(
    state: &AppState,
    cookie: &str,
    dashboard: i64,
    setting: &str,
    value: Value,
    allowed: &[&str],
) {
    for chart_type in CHARTS {
        let body = card(dashboard, chart_type, json!({ setting: value.clone() }));
        let expected = if allowed.contains(&chart_type) {
            StatusCode::CREATED
        } else {
            StatusCode::UNPROCESSABLE_ENTITY
        };
        assert_eq!(
            status(state, cookie, body).await,
            expected,
            "{setting} in {chart_type}"
        );
    }
}

#[tokio::test]
async fn the_kpi_mode_is_for_kpi_cards_only() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    for mode in ["single", "series"] {
        only_in(
            &state,
            &cookie,
            dashboard,
            "kpi_mode",
            json!(mode),
            &["kpi"],
        )
        .await;
    }
    let body = card(dashboard, "kpi", json!({ "kpi_mode": "weekly" }));
    assert_eq!(
        status(&state, &cookie, body).await,
        StatusCode::UNPROCESSABLE_ENTITY
    );
}

#[tokio::test]
async fn better_is_for_kpi_progress_and_gauge_only() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    for better in ["up", "down"] {
        let allowed = ["kpi", "progress", "gauge"];
        only_in(
            &state,
            &cookie,
            dashboard,
            "better",
            json!(better),
            &allowed,
        )
        .await;
    }
    let body = card(dashboard, "kpi", json!({ "better": "sideways" }));
    assert_eq!(
        status(&state, &cookie, body).await,
        StatusCode::UNPROCESSABLE_ENTITY
    );
}

#[tokio::test]
async fn the_second_axis_is_for_combo_cards_only() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    for flag in [true, false] {
        only_in(
            &state,
            &cookie,
            dashboard,
            "second_axis",
            json!(flag),
            &["combo"],
        )
        .await;
    }
    let body = card(dashboard, "combo", json!({ "second_axis": "yes" }));
    assert_eq!(
        status(&state, &cookie, body).await,
        StatusCode::UNPROCESSABLE_ENTITY
    );
}

#[tokio::test]
async fn a_goal_is_required_in_progress_and_refused_elsewhere() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    let goals = [
        json!({ "value": "500000" }),
        json!({ "column": "monthly_target" }),
    ];
    for goal in goals {
        only_in(&state, &cookie, dashboard, "goal", goal, &["progress"]).await;
    }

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

#[tokio::test]
async fn a_range_is_required_in_gauge_and_refused_elsewhere() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    let range = json!({ "min": "0", "max": "100", "cuts": ["60", "80"] });
    only_in(&state, &cookie, dashboard, "range", range, &["gauge"]).await;

    let mut without = card(dashboard, "gauge", json!({}));
    without["visual_config"]
        .as_object_mut()
        .unwrap()
        .remove("range");
    assert_eq!(
        status(&state, &cookie, without).await,
        StatusCode::UNPROCESSABLE_ENTITY
    );
}

#[tokio::test]
async fn a_range_has_two_cuts_strictly_inside_its_ends_in_order() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    let good = [
        json!({ "min": "-50", "max": "50", "cuts": ["-10", "10"] }),
        json!({ "min": "9", "max": "10", "cuts": ["9.5", "9.75"] }),
        json!({ "min": "0", "max": "1", "cuts": ["0.30", "0.6"] }),
    ];
    let bad = [
        json!({ "min": "0", "max": "100", "cuts": [] }),
        json!({ "min": "0", "max": "100", "cuts": ["50"] }),
        json!({ "min": "0", "max": "100", "cuts": ["30", "60", "90"] }),
        json!({ "min": "0", "max": "100", "cuts": ["0", "50"] }),
        json!({ "min": "0", "max": "100", "cuts": ["50", "100"] }),
        json!({ "min": "0", "max": "100", "cuts": ["-1", "50"] }),
        json!({ "min": "0", "max": "100", "cuts": ["50", "101"] }),
        json!({ "min": "0", "max": "100", "cuts": ["80", "60"] }),
        json!({ "min": "0", "max": "100", "cuts": ["60", "60"] }),
        json!({ "min": "0", "max": "100", "cuts": ["60", "60.0"] }),
        json!({ "min": "100", "max": "0", "cuts": ["60", "80"] }),
        json!({ "min": "5", "max": "5", "cuts": ["5", "5"] }),
        json!({ "min": "0", "max": "100", "cuts": ["a", "80"] }),
        json!({ "min": "", "max": "100", "cuts": ["60", "80"] }),
        json!({ "min": "0", "max": "100" }),
        json!({ "min": "0", "cuts": ["60", "80"] }),
        json!({ "min": "0", "max": "100", "cuts": ["60", "80"], "mid": "70" }),
    ];
    for (range, expected) in good.into_iter().map(|r| (r, StatusCode::CREATED)).chain(
        bad.into_iter()
            .map(|r| (r, StatusCode::UNPROCESSABLE_ENTITY)),
    ) {
        let body = card(dashboard, "gauge", json!({ "range": range.clone() }));
        assert_eq!(status(&state, &cookie, body).await, expected, "{range}");
    }
}

#[tokio::test]
async fn lines_are_required_in_combo_and_refused_elsewhere() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    only_in(
        &state,
        &cookie,
        dashboard,
        "lines",
        json!(["rate"]),
        &["combo"],
    )
    .await;

    let mut without = card(dashboard, "combo", json!({}));
    without["visual_config"]
        .as_object_mut()
        .unwrap()
        .remove("lines");
    assert_eq!(
        status(&state, &cookie, without).await,
        StatusCode::UNPROCESSABLE_ENTITY
    );
}

#[tokio::test]
async fn lines_are_some_of_the_y_columns_but_not_all_of_them() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    let mut three = card(dashboard, "combo", json!({ "lines": ["rate"] }));
    three["visual_config"]["y"] = json!(["total", "rate", "count"]);
    assert_eq!(
        status(&state, &cookie, three.clone()).await,
        StatusCode::CREATED
    );
    three["visual_config"]["lines"] = json!(["count", "rate"]);
    assert_eq!(status(&state, &cookie, three).await, StatusCode::CREATED);

    let bad = [
        json!([]),
        json!(["total", "rate"]),
        json!(["rate", "total"]),
        json!(["missing"]),
        json!(["rate", "missing"]),
        json!(["rate", "rate"]),
        json!([" "]),
        json!("rate"),
    ];
    for lines in bad {
        let body = card(dashboard, "combo", json!({ "lines": lines.clone() }));
        let expected = StatusCode::UNPROCESSABLE_ENTITY;
        assert_eq!(status(&state, &cookie, body).await, expected, "{lines}");
    }
}

#[tokio::test]
async fn a_card_without_any_setting_is_saved_in_every_type_that_needs_none() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    for chart_type in CHARTS {
        let mut body = card(dashboard, chart_type, json!({}));
        body["visual_config"] = json!({ "x": "day", "y": ["total", "rate"], "money": ["total"] });
        let expected = match chart_type {
            "progress" | "gauge" | "combo" => StatusCode::UNPROCESSABLE_ENTITY,
            _ => StatusCode::CREATED,
        };
        assert_eq!(
            status(&state, &cookie, body).await,
            expected,
            "{chart_type}"
        );
    }
}

#[tokio::test]
async fn the_settings_come_back_as_they_were_saved_and_an_update_checks_them_too() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, dashboard) = seed(&state).await;
    let range = json!({ "min": "0", "max": "100", "cuts": ["60", "80"] });
    let body = card(
        dashboard,
        "gauge",
        json!({ "range": range, "better": "down" }),
    );
    let sent = call(&state, Method::POST, URI, &cookie, Some(body.clone()))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CREATED);
    // `money` is always sent; the settings after it only when they were saved.
    let mut saved = body["visual_config"].clone();
    saved["money"] = json!([]);
    assert_eq!(sent.body["visual_config"], saved);
    let id = sent.body["id"].as_i64().unwrap();

    let mut update = body.clone();
    update.as_object_mut().unwrap().remove("dashboard_id");
    update["chart_type"] = json!("bar");
    let uri = format!("{URI}/{id}");
    let sent = call(&state, Method::PUT, &uri, &cookie, Some(update.clone()))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);

    update["visual_config"] = json!({ "x": "day", "y": ["total"] });
    let sent = call(&state, Method::PUT, &uri, &cookie, Some(update))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.body["visual_config"],
        json!({ "x": "day", "y": ["total"], "money": [] })
    );
}
