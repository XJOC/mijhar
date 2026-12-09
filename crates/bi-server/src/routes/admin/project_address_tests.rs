//! A saved password goes only to the address it was entered for: a new host,
//! port or user needs the password typed again (plan 2.27).

use axum::http::{Method, StatusCode};
use bi_store::models::Project;
use serde_json::{Value, json};

use super::project_connection_tests::{URI, admin, body, error, saved, send};
use crate::state::AppState;
use crate::test_support::{self, SECRET_KEY};

/// A project saved with the password "pw" at 127.0.0.1:1 as reader.
async fn project_with_password(state: &AppState, cookie: &str) -> (String, Project) {
    let sent = send(
        state,
        cookie,
        Method::POST,
        URI,
        Some(body("sales", json!("pw"))),
    )
    .await;
    let id = sent.body["id"].as_i64().unwrap();
    (format!("{URI}/{id}"), saved(state, id).await)
}

#[tokio::test]
async fn a_new_address_without_a_new_password_is_refused_and_changes_nothing() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let (uri, before) = project_with_password(&state, &cookie).await;

    for (field, value) in [
        ("host", json!("db.example.com")),
        ("port", json!(2)),
        ("user", json!("other")),
    ] {
        let mut changed = body("sales", Value::Null);
        changed["connection"][field] = value;
        let sent = send(&state, &cookie, Method::PUT, &uri, Some(changed)).await;
        error(&sent, StatusCode::UNPROCESSABLE_ENTITY, "invalid_input");
        assert_eq!(saved(&state, before.id).await, before, "{field}");
    }
}

#[tokio::test]
async fn a_new_address_with_a_new_password_is_saved() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let (uri, before) = project_with_password(&state, &cookie).await;

    let mut changed = body("sales", json!("new-pw"));
    changed["connection"]["host"] = json!("db.example.com");
    let sent = send(&state, &cookie, Method::PUT, &uri, Some(changed)).await;
    assert_eq!(sent.status, StatusCode::OK);
    let after = saved(&state, before.id).await;
    assert_eq!(after.db_host.as_deref(), Some("db.example.com"));
    assert_ne!(after.db_password_enc, before.db_password_enc);
}

#[tokio::test]
async fn a_new_address_is_free_when_no_password_is_stored() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let sent = send(
        &state,
        &cookie,
        Method::POST,
        URI,
        Some(body("sales", Value::Null)),
    )
    .await;
    let uri = format!("{URI}/{}", sent.body["id"]);

    let mut changed = body("sales", Value::Null);
    changed["connection"]["host"] = json!("db.example.com");
    let sent = send(&state, &cookie, Method::PUT, &uri, Some(changed)).await;
    assert_eq!(sent.status, StatusCode::OK);
}
