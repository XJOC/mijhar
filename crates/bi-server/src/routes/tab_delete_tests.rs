//! Deleting a tab through its route, and what goes with a deleted dashboard.

use axum::http::{Method, StatusCode};
use bi_store::repos::{tabs, widgets};
use serde_json::{Value, json};

use super::tab_tests::{dashboard, seed, send, tab_names, tab_uri, tabs_uri, two_tabs};
use crate::test_support::{self, fixtures};

#[tokio::test]
async fn deleting_a_tab_moves_its_cards_or_deletes_them() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, folder, dashboard_id) = seed(&state).await;
    let (a, _b) = two_tabs(&state, &cookie, dashboard_id).await;
    let mut added = Vec::new();
    for name in ["C", "D"] {
        let body = json!({ "name": name });
        let sent = send(&state, Method::POST, &tabs_uri(dashboard_id), &cookie, body).await;
        added.push(sent.body["id"].as_i64().unwrap());
    }
    let c = added[0];

    // The two cards are in A. Bad targets first: nothing may change.
    let foreign = fixtures::dashboard(&state.pool, folder, "Other").await;
    two_tabs(&state, &cookie, foreign.id).await;
    let foreign_tab = tabs::list(&state.pool, foreign.id).await.unwrap()[0].id;
    for target in [
        a.to_string(),
        foreign_tab.to_string(),
        "999".to_owned(),
        "abc".to_owned(),
    ] {
        let uri = format!("{}?move_to={target}", tab_uri(a));
        let sent = send(&state, Method::DELETE, &uri, &cookie, Value::Null).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{target}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{target}");
    }
    let sent = send(
        &state,
        Method::DELETE,
        &format!("{}?x=1", tab_uri(a)),
        &cookie,
        Value::Null,
    )
    .await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(tab_names(&state, &cookie, dashboard_id).await.len(), 4);

    let uri = format!("{}?move_to={c}", tab_uri(a));
    let sent = send(&state, Method::DELETE, &uri, &cookie, Value::Null).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    let read = dashboard(&state, &cookie, dashboard_id).await;
    assert!(
        read["widgets"]
            .as_array()
            .unwrap()
            .iter()
            .all(|w| w["tab_id"] == json!(c))
    );
    assert_eq!(read["widgets"].as_array().unwrap().len(), 2);

    let sent = send(&state, Method::DELETE, &tab_uri(c), &cookie, Value::Null).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    let read = dashboard(&state, &cookie, dashboard_id).await;
    assert!(read["widgets"].as_array().unwrap().is_empty());
    assert_eq!(read["tabs"].as_array().unwrap().len(), 2);
    assert_eq!(
        widgets::list(&state.pool, dashboard_id)
            .await
            .unwrap()
            .len(),
        0
    );

    let sent = send(&state, Method::DELETE, &tab_uri(c), &cookie, Value::Null).await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn the_last_but_one_tab_takes_the_other_with_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _folder, dashboard_id) = seed(&state).await;
    let (a, _b) = two_tabs(&state, &cookie, dashboard_id).await;

    let sent = send(&state, Method::DELETE, &tab_uri(a), &cookie, Value::Null).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    let read = dashboard(&state, &cookie, dashboard_id).await;
    assert!(read["tabs"].as_array().unwrap().is_empty());
    assert!(read["widgets"].as_array().unwrap().is_empty());
}

#[tokio::test]
async fn deleting_a_dashboard_deletes_its_tabs() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _folder, dashboard_id) = seed(&state).await;
    two_tabs(&state, &cookie, dashboard_id).await;

    // To the trash, then out of it for good.
    for root in ["admin/dashboards", "admin/trash/dashboard"] {
        let uri = format!("/api/v1/{root}/{dashboard_id}");
        let sent = send(&state, Method::DELETE, &uri, &cookie, Value::Null).await;
        assert_eq!(sent.status, StatusCode::NO_CONTENT);
    }
    assert!(
        tabs::list(&state.pool, dashboard_id)
            .await
            .unwrap()
            .is_empty()
    );
    assert!(
        widgets::list(&state.pool, dashboard_id)
            .await
            .unwrap()
            .is_empty()
    );
}
