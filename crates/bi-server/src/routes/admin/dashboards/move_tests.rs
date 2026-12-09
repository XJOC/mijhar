//! `PUT /admin/dashboards/:id` with another `folder_id`: the move, and what
//! it does to who may open the dashboard.

use axum::http::{Method, StatusCode};
use bi_store::models::{ProjectPermission, Role};
use bi_store::repos::{dashboards, permissions};
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

const URI: &str = "/api/v1/admin/dashboards";

/// Project "alpha" with folders A (holding "Revenue" and a card) and B, and
/// project "beta" with folder C. Returns (dashboard, a, b, c, alpha, beta).
async fn seed(state: &AppState) -> (i64, i64, i64, i64, i64, i64) {
    let alpha = fixtures::project(&state.pool, "alpha", true).await;
    let beta = fixtures::project(&state.pool, "beta", true).await;
    let a = fixtures::folder(&state.pool, alpha.id, "A", 0).await;
    let b = fixtures::folder(&state.pool, alpha.id, "B", 1).await;
    let c = fixtures::folder(&state.pool, beta.id, "C", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, a.id, "Revenue").await;
    fixtures::widget(&state.pool, dashboard.id, "Total", 0).await;
    (dashboard.id, a.id, b.id, c.id, alpha.id, beta.id)
}

async fn put(state: &AppState, cookie: &str, id: i64, body: Value) -> Sent {
    let uri = format!("{URI}/{id}");
    call(state, Method::PUT, &uri, cookie, Some(body))
        .await
        .unwrap()
}

fn body(folder_id: i64) -> Value {
    json!({ "folder_id": folder_id, "title": "Revenue", "description": "", "filters": [] })
}

async fn open(state: &AppState, cookie: &str, id: i64) -> Sent {
    let uri = format!("/api/v1/dashboards/{id}");
    call(state, Method::GET, &uri, cookie, None).await.unwrap()
}

#[tokio::test]
async fn a_dashboard_moves_to_a_folder_of_the_same_or_another_project_with_its_cards() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (dashboard, _a, b, c, ..) = seed(&state).await;

    for target in [b, c] {
        let sent = put(&state, &cookie, dashboard, body(target)).await;
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["folder_id"], json!(target));
        let read = open(&state, &cookie, dashboard).await;
        assert_eq!(read.body["folder_id"], json!(target));
        assert_eq!(read.body["widgets"].as_array().unwrap().len(), 1);
    }
}

#[tokio::test]
async fn a_folder_that_does_not_exist_is_invalid_and_leaves_the_dashboard_where_it_was() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (dashboard, a, ..) = seed(&state).await;

    let sent = put(&state, &cookie, dashboard, body(9999)).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    let stored = dashboards::get(&state.pool, dashboard).await.unwrap();
    assert_eq!(stored.folder_id, a);

    // Without a folder the body is incomplete, and a missing dashboard is not found.
    let no_folder = json!({ "title": "Revenue", "description": "", "filters": [] });
    let sent = put(&state, &cookie, dashboard, no_folder).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    let sent = put(&state, &cookie, 9999, body(a)).await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn who_may_open_the_dashboard_follows_the_folder_it_is_in_now() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, admin) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (old, old_cookie) = signed_in(&state.pool, "old@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (new, new_cookie) = signed_in(&state.pool, "new@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (dashboard, a, _b, c, alpha, beta) = seed(&state).await;
    for (user, project, folder) in [(old.id, alpha, a), (new.id, beta, c)] {
        let grant = ProjectPermission {
            user_id: user,
            project_id: project,
            all_folders: false,
            can_browse_tables: false,
        };
        permissions::grant_project(&state.pool, &grant)
            .await
            .unwrap();
        permissions::grant_folder(&state.pool, user, folder)
            .await
            .unwrap();
    }
    assert_eq!(
        open(&state, &old_cookie, dashboard).await.status,
        StatusCode::OK
    );
    assert_eq!(
        open(&state, &new_cookie, dashboard).await.status,
        StatusCode::FORBIDDEN
    );

    let sent = put(&state, &admin, dashboard, body(c)).await;
    assert_eq!(sent.status, StatusCode::OK);

    assert_eq!(
        open(&state, &old_cookie, dashboard).await.status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        open(&state, &new_cookie, dashboard).await.status,
        StatusCode::OK
    );
}
