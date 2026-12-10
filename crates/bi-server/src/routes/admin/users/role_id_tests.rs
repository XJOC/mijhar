//! The written role of a user, as `/admin/users` reads and writes it.

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::users;
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, roles, signed_in};

const URI: &str = "/api/v1/admin/users";

async fn seed() -> (tempfile::TempDir, AppState, String, i64) {
    let (dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let role = roles::role(&state.pool, "Sales", &[], &[]).await;
    (dir, state, cookie, role)
}

async fn put(state: &AppState, cookie: &str, id: i64, body: Value) -> Sent {
    let uri = format!("{URI}/{id}");
    call(state, Method::PUT, &uri, cookie, Some(body))
        .await
        .unwrap()
}

#[tokio::test]
async fn a_new_user_holds_the_role_sent_and_the_list_says_it() {
    let (_dir, state, cookie, role) = seed().await;
    let body = json!({ "email": "a@x.com", "name": "", "role": "viewer", "role_id": role });
    let sent = call(&state, Method::POST, URI, &cookie, Some(body))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CREATED);
    assert_eq!(sent.body["role_id"], json!(role));
    let list = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
    let ids: Vec<&Value> = list
        .body
        .as_array()
        .unwrap()
        .iter()
        .map(|u| &u["role_id"])
        .collect();
    // By email: a@x.com, then admin@x.com.
    assert_eq!(ids, [&json!(role), &Value::Null]);
}

/// Without the field in the write, every change of a person would take their
/// role away.
#[tokio::test]
async fn a_change_keeps_the_role_it_sends_and_null_removes_it() {
    let (_dir, state, cookie, role) = seed().await;
    let (viewer, _) = roles::holder(&state.pool, "v@x.com", role).await;
    let body = json!({ "role": "viewer", "role_id": role, "is_active": false });
    let sent = put(&state, &cookie, viewer.id, body).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        (&sent.body["role_id"], &sent.body["is_active"]),
        (&json!(role), &json!(false))
    );
    assert_eq!(
        users::get(&state.pool, viewer.id).await.unwrap().role_id,
        Some(role)
    );

    let body = json!({ "role": "viewer", "role_id": null, "is_active": true });
    let sent = put(&state, &cookie, viewer.id, body).await;
    assert_eq!(sent.body["role_id"], Value::Null);
    assert_eq!(
        users::get(&state.pool, viewer.id).await.unwrap().role_id,
        None
    );
}

#[tokio::test]
async fn a_role_that_cannot_be_held_is_invalid() {
    let (_dir, state, cookie, role) = seed().await;
    let (viewer, _) = roles::holder(&state.pool, "v@x.com", role).await;
    let new = |role_name: &str, role_id: Value| json!({ "email": "n@x.com", "name": "", "role": role_name, "role_id": role_id });
    for body in [
        new("admin", json!(role)),
        new("viewer", json!(999)),
        // The field is always sent, `null` for no written role.
        json!({ "email": "n@x.com", "name": "", "role": "viewer" }),
    ] {
        let sent = call(&state, Method::POST, URI, &cookie, Some(body.clone()))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{body}");
    }
    for body in [
        json!({ "role": "admin", "role_id": role, "is_active": true }),
        json!({ "role": "viewer", "role_id": 999, "is_active": true }),
        json!({ "role": "viewer", "is_active": true }),
    ] {
        let sent = put(&state, &cookie, viewer.id, body.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
    }
    let stored = users::get(&state.pool, viewer.id).await.unwrap();
    assert_eq!((stored.role, stored.role_id), (Role::Viewer, Some(role)));
}
