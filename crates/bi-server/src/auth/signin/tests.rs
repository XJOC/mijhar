use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::{sessions, users};
use serde_json::json;

use crate::state::AppState;
use crate::test_support::fixtures;
use crate::test_support::{self, Sent, api_request, call, send, signed_in};

const PASSWORD: &str = "correct horse battery";

async fn post(state: &AppState, path: &str, body: serde_json::Value) -> Sent {
    let uri = format!("/api/v1/auth/{path}");
    send(state, api_request(Method::POST, &uri, None, Some(body)))
        .await
        .unwrap()
}

async fn user_with_password(state: &AppState, email: &str, role: Role) -> i64 {
    let user = fixtures::user(&state.pool, email, "U", role).await.unwrap();
    let hash = state.hasher.hash(PASSWORD.to_owned()).await.unwrap();
    users::set_password_hash(&state.pool, user.id, &hash, None)
        .await
        .unwrap();
    user.id
}

fn login(email: &str, password: &str) -> serde_json::Value {
    json!({ "email": email, "password": password })
}

fn invalid_credentials() -> serde_json::Value {
    json!({ "code": "invalid_credentials" })
}

#[tokio::test]
async fn methods_report_setup_and_oidc() {
    let (_dir, state) = test_support::state().await.unwrap();
    let uri = "/api/v1/auth/methods";
    let request = || api_request(Method::GET, uri, None, None);
    let sent = send(&state, request()).await.unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.body,
        json!({ "setup": true, "oidc": false, "password": true })
    );
    fixtures::user(&state.pool, "a@x.com", "", Role::Admin)
        .await
        .unwrap();
    let sent = send(&state, request()).await.unwrap();
    assert_eq!(
        sent.body,
        json!({ "setup": false, "oidc": false, "password": true })
    );
}

#[tokio::test]
async fn setup_creates_the_admin_and_opens_a_session() {
    let (_dir, state) = test_support::state().await.unwrap();
    let body = json!({ "email": "Boss@X.com", "name": "Boss", "password": PASSWORD });
    let sent = post(&state, "setup", body.clone()).await;
    assert_eq!(sent.status, StatusCode::CREATED);
    assert_eq!(sent.body["email"], "boss@x.com");
    assert_eq!(sent.body["role"], "admin");
    assert!(
        sent.set_cookies
            .iter()
            .any(|c| c.starts_with("mijhar_session=") && c.contains("HttpOnly")),
        "{:?}",
        sent.set_cookies
    );
    let user = users::find_by_email(&state.pool, "boss@x.com")
        .await
        .unwrap()
        .unwrap();
    assert!(user.is_active && user.password_hash.is_some());

    let again = post(&state, "setup", body).await;
    assert_eq!(again.status, StatusCode::NOT_FOUND);
    assert_eq!(again.body, json!({ "code": "not_found" }));
}

#[tokio::test]
async fn setup_checks_origin_and_input() {
    let (_dir, state) = test_support::state().await.unwrap();
    let body = json!({ "email": "boss@x.com", "name": "", "password": PASSWORD });
    let request = axum::http::Request::builder()
        .method(Method::POST)
        .uri("/api/v1/auth/setup")
        .header(axum::http::header::CONTENT_TYPE, "application/json")
        .body(axum::body::Body::from(body.to_string()))
        .unwrap();
    let sent = send(&state, request).await.unwrap();
    assert_eq!(sent.status, StatusCode::FORBIDDEN);

    let short = json!({ "email": "boss@x.com", "name": "", "password": "short" });
    let sent = post(&state, "setup", short).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(sent.body, json!({ "code": "password_too_short" }));
    let long = json!({ "email": "boss@x.com", "name": "", "password": "a".repeat(129) });
    let sent = post(&state, "setup", long).await;
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    let bad_email = json!({ "email": "boss", "name": "", "password": PASSWORD });
    let sent = post(&state, "setup", bad_email).await;
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    assert!(users::is_empty(&state.pool).await.unwrap());
}

#[tokio::test]
async fn two_concurrent_setups_make_one_admin() {
    let (_dir, state) = test_support::state().await.unwrap();
    let first = json!({ "email": "a@x.com", "name": "", "password": PASSWORD });
    let second = json!({ "email": "b@x.com", "name": "", "password": PASSWORD });
    let (a, b) = tokio::join!(post(&state, "setup", first), post(&state, "setup", second));
    let mut statuses = [a.status, b.status];
    statuses.sort();
    assert_eq!(statuses, [StatusCode::CREATED, StatusCode::NOT_FOUND]);
    assert_eq!(users::list(&state.pool).await.unwrap().len(), 1);
}

#[tokio::test]
async fn the_right_password_signs_in() {
    let (_dir, state) = test_support::state().await.unwrap();
    let id = user_with_password(&state, "a@x.com", Role::Viewer).await;
    let sent = post(&state, "password", login("A@X.com", PASSWORD)).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["id"], id);
    assert!(
        sent.set_cookies
            .iter()
            .any(|c| c.starts_with("mijhar_session="))
    );
}

#[tokio::test]
async fn every_failure_is_the_same_answer() {
    let (_dir, state) = test_support::state().await.unwrap();
    user_with_password(&state, "a@x.com", Role::Viewer).await;
    let off = user_with_password(&state, "off@x.com", Role::Viewer).await;
    fixtures::deactivate(&state.pool, off).await.unwrap();
    fixtures::user(&state.pool, "none@x.com", "", Role::Viewer)
        .await
        .unwrap();
    let cases = [
        login("a@x.com", "wrong wrong wrong"),
        login("ghost@x.com", PASSWORD),
        login("off@x.com", PASSWORD),
        login("none@x.com", PASSWORD),
        login("a@x.com", &"a".repeat(500)),
    ];
    for body in cases {
        let sent = post(&state, "password", body.clone()).await;
        assert_eq!(sent.status, StatusCode::UNAUTHORIZED, "{body}");
        assert_eq!(sent.body, invalid_credentials());
        assert!(sent.set_cookies.is_empty());
    }
}

#[tokio::test]
async fn the_sixth_attempt_is_refused_even_with_the_right_password() {
    let (_dir, state) = test_support::state().await.unwrap();
    user_with_password(&state, "a@x.com", Role::Viewer).await;
    for _ in 0..5 {
        let sent = post(&state, "password", login("a@x.com", "wrong wrong wrong")).await;
        assert_eq!(sent.status, StatusCode::UNAUTHORIZED);
    }
    let sent = post(&state, "password", login("A@x.com", PASSWORD)).await;
    assert_eq!(sent.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(sent.body, json!({ "code": "too_many_attempts" }));
    assert!(sent.set_cookies.is_empty());
    let wait: u64 = sent.retry_after.unwrap().parse().unwrap();
    assert!((800..=901).contains(&wait), "{wait}");
}

#[tokio::test]
async fn a_good_sign_in_resets_the_count() {
    let (_dir, state) = test_support::state().await.unwrap();
    user_with_password(&state, "a@x.com", Role::Viewer).await;
    for _ in 0..4 {
        post(&state, "password", login("a@x.com", "wrong wrong wrong")).await;
    }
    let sent = post(&state, "password", login("a@x.com", PASSWORD)).await;
    assert_eq!(sent.status, StatusCode::OK);
    for _ in 0..4 {
        let sent = post(&state, "password", login("a@x.com", "wrong wrong wrong")).await;
        assert_eq!(sent.status, StatusCode::UNAUTHORIZED);
    }
}

#[tokio::test]
async fn admin_sets_a_password_and_other_sessions_end() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (admin, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (viewer, viewer_cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let uri = |id: i64| format!("/api/v1/admin/users/{id}/password");
    let body = json!({ "password": PASSWORD });

    let sent = call(
        &state,
        Method::PUT,
        &uri(viewer.id),
        &cookie,
        Some(body.clone()),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    let gone = viewer_cookie.trim_start_matches("mijhar_session=");
    let stored = crate::auth::stored_id(gone);
    assert!(
        sessions::find_active(&state.pool, &stored)
            .await
            .unwrap()
            .is_none()
    );
    let signed = post(&state, "password", login("v@x.com", PASSWORD)).await;
    assert_eq!(signed.status, StatusCode::OK);

    // The admin's own session survives a change to their own password.
    let sent = call(&state, Method::PUT, &uri(admin.id), &cookie, Some(body))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    let me = call(&state, Method::GET, "/api/v1/auth/me", &cookie, None)
        .await
        .unwrap();
    assert_eq!(me.status, StatusCode::OK);
}

#[tokio::test]
async fn set_password_refuses_viewers_short_passwords_and_unknown_users() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (admin, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (_viewer, viewer_cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let uri = format!("/api/v1/admin/users/{}/password", admin.id);
    let body = json!({ "password": PASSWORD });
    let sent = call(
        &state,
        Method::PUT,
        &uri,
        &viewer_cookie,
        Some(body.clone()),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    let short = json!({ "password": "short" });
    let sent = call(&state, Method::PUT, &uri, &cookie, Some(short))
        .await
        .unwrap();
    assert_eq!(sent.body, json!({ "code": "password_too_short" }));
    let sent = call(
        &state,
        Method::PUT,
        "/api/v1/admin/users/999/password",
        &cookie,
        Some(body),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn users_list_shows_has_password() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_admin, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    user_with_password(&state, "p@x.com", Role::Viewer).await;
    let sent = call(&state, Method::GET, "/api/v1/admin/users", &cookie, None)
        .await
        .unwrap();
    let flags: Vec<_> = sent
        .body
        .as_array()
        .unwrap()
        .iter()
        .map(|u| u["has_password"].clone())
        .collect();
    assert_eq!(flags, [json!(false), json!(true)]);
}

#[tokio::test]
async fn oidc_only_closes_both_local_forms_and_keeps_provider_sign_in() {
    let (_dir, mut state) = test_support::state_with_sign_in(&["x.com"], true)
        .await
        .unwrap();
    let methods = || api_request(Method::GET, "/api/v1/auth/methods", None, None);
    let mixed = send(&state, methods()).await.unwrap();
    assert_eq!(
        mixed.body,
        json!({"setup":true,"oidc":true,"password":true})
    );
    std::sync::Arc::make_mut(&mut state.config)
        .oidc
        .as_mut()
        .unwrap()
        .only = true;
    let only = send(&state, methods()).await.unwrap();
    assert_eq!(
        only.body,
        json!({"setup":false,"oidc":true,"password":false})
    );
    let email = "admin@x.com";
    let setup = post(
        &state,
        "setup",
        json!({"email":email,"name":"Admin","password":PASSWORD}),
    )
    .await;
    assert_eq!(setup.status, StatusCode::NOT_FOUND);
    assert!(setup.set_cookies.is_empty());
    assert!(users::is_empty(&state.pool).await.unwrap());
    user_with_password(&state, email, Role::Admin).await;
    let local = post(&state, "password", login(email, PASSWORD)).await;
    assert_eq!(local.status, StatusCode::NOT_FOUND);
    assert!(local.set_cookies.is_empty());
    let identity = crate::auth::Identity {
        issuer: "https://accounts.google.com".to_owned(),
        subject: "admin".to_owned(),
        email: Some(email.to_owned()),
        email_verified: Some(true),
        hosted_domain: Some("x.com".to_owned()),
        name: None,
    };
    let provider = crate::auth::admit(&state, &identity).await.unwrap();
    assert_eq!(provider.name(), "mijhar_session");
}

#[tokio::test]
async fn connector_login_limits_even_an_admin_session_to_the_three_read_tools() {
    let (_dir, state) = test_support::state().await.unwrap();
    user_with_password(&state, "mcp@x.com", Role::Admin).await;
    let mut request = api_request(
        Method::POST,
        "/api/v1/auth/password",
        None,
        Some(login("mcp@x.com", PASSWORD)),
    );
    request
        .headers_mut()
        .insert("x-mijhar-client", "mcp".parse().unwrap());
    let response = send(&state, request).await.unwrap();
    assert_eq!(response.status, StatusCode::OK);
    let cookie = response.set_cookies[0].split(';').next().unwrap();
    assert!(cookie.starts_with("mijhar_session=mcp."));
    for (method, path, status) in [
        (Method::GET, "workspace/tree", StatusCode::OK),
        (Method::GET, "projects/123/schema", StatusCode::NOT_FOUND),
        (
            Method::POST,
            "admin/drafts/preview",
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
        (Method::POST, "admin/questions", StatusCode::FORBIDDEN),
        (Method::GET, "questions", StatusCode::FORBIDDEN),
        (Method::POST, "admin/drafts/import/a", StatusCode::FORBIDDEN),
    ] {
        let path = format!("/api/v1/{path}");
        let sent = call(&state, method, &path, cookie, Some(json!({})))
            .await
            .unwrap();
        assert_eq!(sent.status, status, "{path}");
    }
    let stripped = cookie.replace("mcp.", "");
    let read = call(
        &state,
        Method::GET,
        "/api/v1/workspace/tree",
        &stripped,
        None,
    )
    .await
    .unwrap();
    assert_eq!(read.status, StatusCode::UNAUTHORIZED);
}
