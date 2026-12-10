//! The one role of a user, as `/admin/users` reads and writes it.

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::users;
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, roles, signed_in};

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
    let body = json!({ "email": "a@x.com", "name": "", "role_id": role });
    let sent = call(&state, Method::POST, URI, &cookie, Some(body))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CREATED);
    assert_eq!(sent.body["role_id"], json!(role));
    let list = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
    let held: Vec<(&Value, &Value)> = list
        .body
        .as_array()
        .unwrap()
        .iter()
        .map(|u| (&u["role"], &u["role_id"]))
        .collect();
    let admin = fixtures::role_id(&state.pool, "مدير").await;
    // By email: a@x.com, then admin@x.com.
    assert_eq!(
        held,
        [
            (&json!("viewer"), &json!(role)),
            (&json!("admin"), &json!(admin))
        ]
    );
}

/// The admin role makes a person an admin, and another role ends it.
#[tokio::test]
async fn a_change_of_role_changes_what_a_person_is() {
    let (_dir, state, cookie, role) = seed().await;
    let (viewer, _) = roles::holder(&state.pool, "v@x.com", role).await;
    let admin = fixtures::role_id(&state.pool, "مدير").await;
    for (role_id, kind, active) in [(admin, "admin", true), (role, "viewer", false)] {
        let body = json!({ "role_id": role_id, "is_active": active });
        let sent = put(&state, &cookie, viewer.id, body).await;
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
        assert_eq!(
            (
                &sent.body["role"],
                &sent.body["role_id"],
                &sent.body["is_active"]
            ),
            (&json!(kind), &json!(role_id), &json!(active))
        );
        let stored = users::get(&state.pool, viewer.id).await.unwrap();
        assert_eq!((stored.role_id, stored.is_active), (role_id, active));
    }
}

#[tokio::test]
async fn a_role_that_does_not_exist_is_invalid_and_changes_nothing() {
    let (_dir, state, cookie, role) = seed().await;
    let (viewer, _) = roles::holder(&state.pool, "v@x.com", role).await;
    let body = json!({ "email": "n@x.com", "name": "", "role_id": 999 });
    let sent = call(&state, Method::POST, URI, &cookie, Some(body))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    for body in [
        json!({ "role_id": 999, "is_active": false }),
        json!({ "role_id": null, "is_active": true }),
        json!({ "is_active": true }),
        json!({ "role": "viewer", "role_id": role, "is_active": true }),
    ] {
        let sent = put(&state, &cookie, viewer.id, body.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
    }
    let stored = users::get(&state.pool, viewer.id).await.unwrap();
    assert_eq!((stored.role_id, stored.is_active), (role, true));
    assert_eq!(users::list(&state.pool).await.unwrap().len(), 2);
}
