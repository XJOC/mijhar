//! First-run setup and password sign-in (`/auth/methods`, `/auth/setup`,
//! `/auth/password`).

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum_extra::extract::cookie::CookieJar;
use bi_store::StoreError;
use bi_store::models::User;
use bi_store::repos::users;
use serde::{Deserialize, Serialize};

use super::{MeResponse, password, session};
use crate::error::AppError;
use crate::routes::input::{JsonBody, require};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub(super) struct Methods {
    /// No user exists yet, so the setup page is open.
    setup: bool,
    oidc: bool,
}

pub(super) async fn methods(State(state): State<AppState>) -> Result<Json<Methods>, AppError> {
    Ok(Json(Methods {
        setup: users::is_empty(&state.pool).await?,
        oidc: state.config.oidc.is_some(),
    }))
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Setup {
    email: String,
    name: String,
    password: String,
}

pub(super) async fn setup(
    State(state): State<AppState>,
    jar: CookieJar,
    JsonBody(input): JsonBody<Setup>,
) -> Result<(StatusCode, CookieJar, Json<MeResponse>), AppError> {
    // Closed after the first user: answered before any validation or hashing.
    if !users::is_empty(&state.pool).await? {
        return Err(StoreError::NotFound.into());
    }
    require(password::is_email(&input.email))?;
    password::validate(&input.password)?;
    let hash = state.hasher.hash(input.password).await?;
    // A concurrent setup may have won since the check above.
    let user = users::create_first_admin(&state.pool, &input.email, &input.name, &hash)
        .await?
        .ok_or(StoreError::NotFound)?;
    tracing::info!(user_id = user.id, "first admin created");
    let cookie = session::start(&state.pool, user.id).await?;
    let me = MeResponse::of(&state.pool, user).await?;
    Ok((StatusCode::CREATED, jar.add(cookie), Json(me)))
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Credentials {
    email: String,
    password: String,
}

pub(super) async fn sign_in(
    State(state): State<AppState>,
    jar: CookieJar,
    JsonBody(input): JsonBody<Credentials>,
) -> Result<(CookieJar, Json<MeResponse>), AppError> {
    if let Err(retry_after) = state.attempts.begin(&input.email) {
        tracing::info!("password sign-in refused: too many attempts");
        return Err(AppError::TooManyAttempts { retry_after });
    }
    let user = check(&state, &input).await?;
    state.attempts.succeeded(&input.email);
    tracing::info!(user_id = user.id, "signed in with a password");
    let cookie = session::start(&state.pool, user.id).await?;
    let me = MeResponse::of(&state.pool, user).await?;
    Ok((jar.add(cookie), Json(me)))
}

/// The user when the email and password are right. Every reason to refuse
/// is `invalid_credentials`, and an unknown user costs the same hash as a
/// known one.
async fn check(state: &AppState, input: &Credentials) -> Result<User, AppError> {
    let user = users::find_by_email(&state.pool, input.email.trim())
        .await?
        .filter(|user| user.is_active);
    let stored = user.as_ref().and_then(|user| user.password_hash.clone());
    let right = if password::within_limit(&input.password) {
        state.hasher.verify(input.password.clone(), stored).await?
    } else {
        false
    };
    match user {
        Some(user) if right => Ok(user),
        _ => {
            tracing::info!("password sign-in failed");
            Err(AppError::InvalidCredentials)
        }
    }
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use bi_store::repos::{sessions, users};
    use serde_json::json;

    use crate::state::AppState;
    use crate::test_support::{self, Sent, api_request, call, send, signed_in};

    const PASSWORD: &str = "correct horse battery";

    async fn post(state: &AppState, path: &str, body: serde_json::Value) -> Sent {
        let uri = format!("/api/v1/auth/{path}");
        send(state, api_request(Method::POST, &uri, None, Some(body)))
            .await
            .unwrap()
    }

    async fn user_with_password(state: &AppState, email: &str, role: Role) -> i64 {
        let user = users::create(&state.pool, email, "U", role).await.unwrap();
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
        assert_eq!(sent.body, json!({ "setup": true, "oidc": false }));
        users::create(&state.pool, "a@x.com", "", Role::Admin)
            .await
            .unwrap();
        let sent = send(&state, request()).await.unwrap();
        assert_eq!(sent.body, json!({ "setup": false, "oidc": false }));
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
        users::update(&state.pool, off, Role::Viewer, false, None)
            .await
            .unwrap();
        users::create(&state.pool, "none@x.com", "", Role::Viewer)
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
}
