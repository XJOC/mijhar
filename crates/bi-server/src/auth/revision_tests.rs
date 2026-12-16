use axum::http::{Method, StatusCode, header};
use bi_store::models::Role;
use bi_store::repos::sessions;
use sqlx::types::chrono::Utc;
use tower::ServiceExt;

use super::{session::SESSION_COOKIE, stored_id};
use crate::state::AppState;
use crate::test_support::{self, api_request, call, roles, signed_in};

const ME: &str = "/api/v1/auth/me";

async fn revision(state: &AppState, cookie: &str) -> String {
    let sent = call(state, Method::GET, ME, cookie, None).await.unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    sent.body["access_revision"].as_str().unwrap().to_owned()
}

#[tokio::test]
async fn revision_tracks_session_field_state_and_role_independently() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let role = roles::role(pool, "Another viewer", &[], &[]).await;
    let (user, cookie) = signed_in(pool, "viewer@example.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let first = revision(&state, &cookie).await;
    assert_eq!(first, revision(&state, &cookie).await);

    let other = "second-fixed-session";
    let expiry = Utc::now().naive_utc() + std::time::Duration::from_secs(3600);
    sessions::create(pool, &stored_id(other), user.id, expiry)
        .await
        .unwrap();
    assert_ne!(
        first,
        revision(&state, &format!("{SESSION_COOKIE}={other}")).await
    );
    assert_eq!(first, revision(&state, &cookie).await);

    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(pool)
        .await
        .unwrap();
    let changed = revision(&state, &cookie).await;
    assert_ne!(first, changed);

    sqlx::query("UPDATE user_roles SET role_id = ? WHERE user_id = ?")
        .bind(role)
        .bind(user.id)
        .execute(pool)
        .await
        .unwrap();
    assert_ne!(changed, revision(&state, &cookie).await);
}

#[tokio::test]
async fn revision_is_private_and_cannot_open_a_session() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, cookie) = signed_in(&state.pool, "a@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    let request = api_request(Method::GET, ME, Some(&cookie), None);
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "private, no-store"
    );

    let raw = cookie.split_once('=').unwrap().1;
    let value = revision(&state, &cookie).await;
    assert_ne!(value, raw);
    assert_ne!(value, stored_id(raw));
    let replay = format!("{SESSION_COOKIE}={value}");
    let denied = call(&state, Method::GET, ME, &replay, None).await.unwrap();
    assert_eq!(denied.status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn inactive_account_gets_no_revision_even_with_a_live_session() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, cookie) = signed_in(&state.pool, "inactive@example.com", Role::Viewer, 3600)
        .await
        .unwrap();
    sqlx::query("UPDATE users SET is_active = 0 WHERE id = ?")
        .bind(user.id)
        .execute(&state.pool)
        .await
        .unwrap();
    let denied = call(&state, Method::GET, ME, &cookie, None).await.unwrap();
    assert_eq!(denied.status, StatusCode::UNAUTHORIZED);
    assert_eq!(denied.body, serde_json::json!({"code": "unauthenticated"}));
}
