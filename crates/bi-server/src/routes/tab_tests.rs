//! The tabs routes end to end: the rule itself is tested in `bi-store`, so
//! these cover what the HTTP layer adds (shape, codes, who may call).

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::tabs;
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

/// An admin session and a dashboard "Revenue" with two cards.
/// Returns the cookie, the folder id and the dashboard id.
pub(super) async fn seed(state: &AppState) -> (String, i64, i64) {
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "sales", true).await;
    let folder = fixtures::folder(&state.pool, project.id, "Main", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
    fixtures::widget(&state.pool, dashboard.id, "first", 0).await;
    fixtures::widget(&state.pool, dashboard.id, "second", 1).await;
    (cookie, folder.id, dashboard.id)
}

pub(super) async fn send(
    state: &AppState,
    method: Method,
    uri: &str,
    cookie: &str,
    body: Value,
) -> Sent {
    let body = (!body.is_null()).then_some(body);
    call(state, method, uri, cookie, body).await.unwrap()
}

pub(super) fn tabs_uri(dashboard: i64) -> String {
    format!("/api/v1/admin/dashboards/{dashboard}/tabs")
}

pub(super) fn tab_uri(tab: i64) -> String {
    format!("/api/v1/admin/tabs/{tab}")
}

pub(super) async fn dashboard(state: &AppState, cookie: &str, id: i64) -> Value {
    let uri = format!("/api/v1/dashboards/{id}");
    let sent = send(state, Method::GET, &uri, cookie, Value::Null).await;
    assert_eq!(sent.status, StatusCode::OK);
    sent.body
}

/// The dashboard's tabs as (name, position), in the order they come.
pub(super) async fn tab_names(state: &AppState, cookie: &str, id: i64) -> Vec<(String, i64)> {
    let body = dashboard(state, cookie, id).await;
    let tabs = body["tabs"].as_array().unwrap();
    tabs.iter()
        .map(|t| {
            (
                t["name"].as_str().unwrap().to_owned(),
                t["position"].as_i64().unwrap(),
            )
        })
        .collect()
}

/// Makes tabs A and B and returns their ids.
pub(super) async fn two_tabs(state: &AppState, cookie: &str, dashboard: i64) -> (i64, i64) {
    let body = json!({ "name": "B", "first_name": "A" });
    let sent = send(state, Method::POST, &tabs_uri(dashboard), cookie, body).await;
    assert_eq!(sent.status, StatusCode::CREATED);
    let listed = tabs::list(&state.pool, dashboard).await.unwrap();
    (listed[0].id, listed[1].id)
}

#[tokio::test]
async fn the_first_pair_and_a_later_tab() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _folder, dashboard_id) = seed(&state).await;
    assert!(
        dashboard(&state, &cookie, dashboard_id).await["tabs"]
            .as_array()
            .unwrap()
            .is_empty()
    );

    let body = json!({ "name": "Second", "first_name": "First" });
    let sent = send(&state, Method::POST, &tabs_uri(dashboard_id), &cookie, body).await;
    assert_eq!(sent.status, StatusCode::CREATED);
    assert_eq!(sent.body["name"], json!("Second"));
    assert_eq!(sent.body["position"], json!(1));
    let mut keys: Vec<_> = sent.body.as_object().unwrap().keys().cloned().collect();
    keys.sort();
    assert_eq!(keys, ["id", "name", "position"]);

    let sent = send(
        &state,
        Method::POST,
        &tabs_uri(dashboard_id),
        &cookie,
        json!({ "name": "Third" }),
    )
    .await;
    assert_eq!(sent.status, StatusCode::CREATED);
    assert_eq!(sent.body["position"], json!(2));

    let read = dashboard(&state, &cookie, dashboard_id).await;
    let names: Vec<_> = read["tabs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["name"].clone())
        .collect();
    assert_eq!(names, [json!("First"), json!("Second"), json!("Third")]);
    let first = read["tabs"][0]["id"].clone();
    assert!(
        read["widgets"]
            .as_array()
            .unwrap()
            .iter()
            .all(|w| w["tab_id"] == first)
    );
}

/// Posts each body to the dashboard's tabs route and expects `invalid_input`.
async fn all_invalid(state: &AppState, cookie: &str, dashboard: i64, bodies: Vec<Value>) {
    for body in bodies {
        let uri = tabs_uri(dashboard);
        let sent = send(state, Method::POST, &uri, cookie, body.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{body}");
    }
}

#[tokio::test]
async fn bad_input_for_a_first_pair_is_invalid_and_writes_nothing() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _folder, dashboard_id) = seed(&state).await;
    let long = "x".repeat(61);
    let bodies = vec![
        json!({ "name": "B" }),
        json!({ "name": "", "first_name": "A" }),
        json!({ "name": "  ", "first_name": "A" }),
        json!({ "name": long, "first_name": "A" }),
        json!({ "name": "B", "first_name": "" }),
        json!({ "name": "B", "first_name": " " }),
        json!({ "name": "B", "first_name": long }),
        json!({ "first_name": "A" }),
        json!({ "name": "B", "first_name": "A", "position": 0 }),
        json!({ "name": 7, "first_name": "A" }),
    ];
    all_invalid(&state, &cookie, dashboard_id, bodies).await;
    assert!(tab_names(&state, &cookie, dashboard_id).await.is_empty());
}

#[tokio::test]
async fn bad_input_for_a_later_tab_is_invalid_and_writes_nothing() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _folder, dashboard_id) = seed(&state).await;
    two_tabs(&state, &cookie, dashboard_id).await;
    let bodies = vec![
        json!({ "name": "C", "first_name": "D" }),
        json!({ "name": "C", "first_name": null, "extra": 1 }),
        json!({ "name": "" }),
        json!({ "name": "x".repeat(61) }),
    ];
    all_invalid(&state, &cookie, dashboard_id, bodies).await;
    assert_eq!(tab_names(&state, &cookie, dashboard_id).await.len(), 2);
}

#[tokio::test]
async fn a_dashboard_id_that_is_not_a_number_or_not_found_is_told_apart() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _folder, _dashboard) = seed(&state).await;
    let uri = "/api/v1/admin/dashboards/abc/tabs";
    let sent = send(&state, Method::POST, uri, &cookie, json!({ "name": "C" })).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);

    let body = json!({ "name": "B", "first_name": "A" });
    let sent = send(&state, Method::POST, &tabs_uri(999), &cookie, body).await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.body, json!({ "code": "not_found" }));
}

#[tokio::test]
async fn a_repeated_name_is_a_conflict() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, folder, dashboard_id) = seed(&state).await;
    let same = json!({ "name": "A", "first_name": "A" });
    let sent = send(&state, Method::POST, &tabs_uri(dashboard_id), &cookie, same).await;
    assert_eq!(sent.status, StatusCode::CONFLICT);
    assert_eq!(sent.body, json!({ "code": "conflict" }));
    assert!(tab_names(&state, &cookie, dashboard_id).await.is_empty());

    let (_a, b) = two_tabs(&state, &cookie, dashboard_id).await;
    let sent = send(
        &state,
        Method::POST,
        &tabs_uri(dashboard_id),
        &cookie,
        json!({ "name": "A" }),
    )
    .await;
    assert_eq!(sent.status, StatusCode::CONFLICT);
    let sent = send(
        &state,
        Method::PUT,
        &tab_uri(b),
        &cookie,
        json!({ "name": "A", "position": 1 }),
    )
    .await;
    assert_eq!(sent.status, StatusCode::CONFLICT);

    // The same names on another dashboard are fine.
    let other = fixtures::dashboard(&state.pool, folder, "Other").await;
    two_tabs(&state, &cookie, other.id).await;
}

#[tokio::test]
async fn rename_and_move_a_tab() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _folder, dashboard_id) = seed(&state).await;
    let (_a, b) = two_tabs(&state, &cookie, dashboard_id).await;

    let sent = send(
        &state,
        Method::PUT,
        &tab_uri(b),
        &cookie,
        json!({ "name": "B2", "position": 0 }),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body, json!({ "id": b, "name": "B2", "position": 0 }));
    assert_eq!(
        tab_names(&state, &cookie, dashboard_id).await,
        [("B2".to_owned(), 0), ("A".to_owned(), 1)]
    );

    let bad = [
        json!({ "name": "", "position": 0 }),
        json!({ "name": "x".repeat(61), "position": 0 }),
        json!({ "name": "B2", "position": -1 }),
        json!({ "name": "B2" }),
        json!({ "position": 0 }),
        json!({ "name": "B2", "position": 0, "first_name": "A" }),
    ];
    for body in bad {
        let sent = send(&state, Method::PUT, &tab_uri(b), &cookie, body.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
    }
    let sent = send(
        &state,
        Method::PUT,
        &tab_uri(999),
        &cookie,
        json!({ "name": "x", "position": 0 }),
    )
    .await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_viewer_reads_the_tabs_and_may_not_change_them() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, folder, dashboard_id) = seed(&state).await;
    let (a, _b) = two_tabs(&state, &cookie, dashboard_id).await;
    let (viewer, viewer_cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let project = bi_store::repos::folders::get(&state.pool, folder)
        .await
        .unwrap()
        .project_id;
    bi_store::repos::permissions::grant_project(
        &state.pool,
        &bi_store::models::ProjectPermission {
            user_id: viewer.id,
            project_id: project,
            all_folders: true,
            can_browse_tables: false,
        },
    )
    .await
    .unwrap();

    let read = dashboard(&state, &viewer_cookie, dashboard_id).await;
    assert_eq!(read["tabs"].as_array().unwrap().len(), 2);
    let sent = send(
        &state,
        Method::POST,
        &tabs_uri(dashboard_id),
        &viewer_cookie,
        json!({ "name": "C" }),
    )
    .await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    let sent = send(
        &state,
        Method::DELETE,
        &tab_uri(a),
        &viewer_cookie,
        Value::Null,
    )
    .await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert_eq!(tab_names(&state, &cookie, dashboard_id).await.len(), 2);
}
