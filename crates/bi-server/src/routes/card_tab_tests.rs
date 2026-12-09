//! The tab a widget is saved with, through the widget routes.

use axum::http::{Method, StatusCode};
use bi_store::repos::{tabs, widgets};
use serde_json::{Value, json};

use super::tab_tests::{seed, send, two_tabs};
use crate::test_support::{self, fixtures};

/// The one database each test creates first, which its cards read.
const DATABASE: i64 = 1;

fn card(dashboard_id: i64, tab_id: Value) -> Value {
    json!({
        "dashboard_id": dashboard_id, "tab_id": tab_id, "title": "Total", "chart_type": "bar",
        "project_id": DATABASE,
        "sql_query": "SELECT 1", "visual_config": { "x": "day", "y": ["total"] },
        "position": 5, "width": 2, "height": 2
    })
}

const WIDGETS_URI: &str = "/api/v1/admin/widgets";

#[tokio::test]
async fn a_card_of_a_dashboard_without_tabs_takes_no_tab() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _folder, dashboard_id) = seed(&state).await;

    let body = card(dashboard_id, json!(1));
    let sent = send(&state, Method::POST, WIDGETS_URI, &cookie, body).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));

    let mut absent = card(dashboard_id, Value::Null);
    absent.as_object_mut().unwrap().remove("tab_id");
    for body in [absent, card(dashboard_id, Value::Null)] {
        let sent = send(&state, Method::POST, WIDGETS_URI, &cookie, body).await;
        assert_eq!(sent.status, StatusCode::CREATED);
        assert_eq!(sent.body["tab_id"], Value::Null);
    }
}

#[tokio::test]
async fn a_card_of_a_dashboard_with_tabs_takes_one_of_its_tabs() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, folder, dashboard_id) = seed(&state).await;
    let plain = fixtures::dashboard(&state.pool, folder, "Plain").await;
    let (a, _b) = two_tabs(&state, &cookie, dashboard_id).await;
    let foreign = fixtures::dashboard(&state.pool, folder, "Other").await;
    two_tabs(&state, &cookie, foreign.id).await;
    let foreign_tab = tabs::list(&state.pool, foreign.id).await.unwrap()[0].id;

    for bad in [Value::Null, json!(999), json!(foreign_tab)] {
        let body = card(dashboard_id, bad.clone());
        let sent = send(&state, Method::POST, WIDGETS_URI, &cookie, body).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{bad}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{bad}");
    }
    // A tab of the right kind on the wrong dashboard.
    let sent = send(
        &state,
        Method::POST,
        WIDGETS_URI,
        &cookie,
        card(plain.id, json!(a)),
    )
    .await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);

    let sent = send(
        &state,
        Method::POST,
        WIDGETS_URI,
        &cookie,
        card(dashboard_id, json!(a)),
    )
    .await;
    assert_eq!(sent.status, StatusCode::CREATED);
    assert_eq!(sent.body["tab_id"], json!(a));
}

#[tokio::test]
async fn an_update_moves_a_card_between_tabs_under_the_same_rules() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, folder, dashboard_id) = seed(&state).await;
    let (a, b) = two_tabs(&state, &cookie, dashboard_id).await;
    let foreign = fixtures::dashboard(&state.pool, folder, "Other").await;
    two_tabs(&state, &cookie, foreign.id).await;
    let foreign_tab = tabs::list(&state.pool, foreign.id).await.unwrap()[0].id;
    let sent = send(
        &state,
        Method::POST,
        WIDGETS_URI,
        &cookie,
        card(dashboard_id, json!(a)),
    )
    .await;
    let id = sent.body["id"].as_i64().unwrap();

    let mut update = card(dashboard_id, json!(b));
    update.as_object_mut().unwrap().remove("dashboard_id");
    let uri = format!("{WIDGETS_URI}/{id}");
    let sent = send(&state, Method::PUT, &uri, &cookie, update.clone()).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["tab_id"], json!(b));
    for bad in [Value::Null, json!(999), json!(foreign_tab)] {
        update["tab_id"] = bad.clone();
        let sent = send(&state, Method::PUT, &uri, &cookie, update.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{bad}");
    }
    let stored = widgets::get(&state.pool, id).await.unwrap();
    assert_eq!(stored.widget.tab_id, Some(b));
}
