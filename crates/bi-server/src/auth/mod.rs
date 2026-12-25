//! Sign-in, sessions and the `Origin` check.

mod access;
#[cfg(test)]
mod admin_tests;
mod admission;
mod attempts;
mod cookie;
#[cfg(test)]
mod delivery_tests;
#[cfg(feature = "dev-login")]
mod dev_login;
mod flow;
pub(crate) mod hex;
mod identity;
mod oidc;
mod origin;
pub(crate) mod password;
pub(crate) mod provider;
#[cfg(test)]
mod revision_tests;
mod session;
mod signin;

use axum::extract::State;
use axum::http::{StatusCode, header};
use axum::response::IntoResponse;
use axum::routing::{get, post};
use axum::{Json, Router};
use axum_extra::extract::cookie::CookieJar;
use bi_store::models::{Role, User};
use serde::Serialize;

pub(crate) use access::{AdminAccess, BrowserAccess};
pub(crate) use admission::SignInRules;
pub(crate) use attempts::Attempts;
#[cfg(test)]
pub(crate) use identity::Identity;
#[cfg(test)]
pub(crate) use oidc::admit;
pub use origin::require_same_origin;
pub use session::{AdminUser, CurrentUser};
pub(crate) use session::{current_stored_id, new_session_id, stored_id};

use crate::error::AppError;
use crate::state::AppState;

pub fn router() -> Router<AppState> {
    let router = Router::new()
        .route("/oidc/start", get(oidc::start))
        .route("/oidc/callback", get(oidc::callback))
        .route("/methods", get(signin::methods))
        .route("/setup", post(signin::setup))
        .route("/password", post(signin::sign_in))
        .route("/me", get(me))
        .route("/logout", post(logout));
    #[cfg(feature = "dev-login")]
    let router = router.route("/dev-login", get(dev_login::dev_login));
    router
}

/// `GET /auth/me`, as fixed in section 8 of the plan.
#[derive(Debug, Serialize)]
pub(super) struct MeResponse {
    id: i64,
    email: String,
    name: String,
    role: RoleName,
    /// The one role the user holds.
    role_id: i64,
    role_name: String,
    /// Whether there is a password of their own to change.
    has_password: bool,
}

impl From<User> for MeResponse {
    fn from(user: User) -> Self {
        Self {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role.into(),
            role_id: user.role_id,
            role_name: user.role_name,
            has_password: user.password_hash.is_some(),
        }
    }
}

#[derive(Serialize)]
struct SessionResponse {
    #[serde(flatten)]
    account: MeResponse,
    access_revision: String,
}

async fn me(State(state): State<AppState>, jar: CookieJar) -> impl IntoResponse {
    let body = session::current_access(&state.pool, &jar)
        .await
        .map(|session| {
            Json(SessionResponse {
                account: session.user.into(),
                access_revision: session.revision,
            })
        });
    ([(header::CACHE_CONTROL, "private, no-store")], body)
}

async fn logout(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<(CookieJar, StatusCode), AppError> {
    let jar = session::end(&state.pool, jar).await?;
    Ok((jar, StatusCode::NO_CONTENT))
}

/// `Role` as the API spells it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum RoleName {
    Admin,
    Viewer,
}

impl From<Role> for RoleName {
    fn from(role: Role) -> Self {
        match role {
            Role::Admin => Self::Admin,
            Role::Viewer => Self::Viewer,
        }
    }
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::{Method, Request, StatusCode, header};
    use bi_store::models::Role;
    use bi_store::repos::{sessions, users};

    use super::SignInRules;
    use super::identity::{Identity, sign_in};
    use super::session;
    use crate::test_support::fixtures;
    use crate::test_support::{self, PUBLIC_URL, api_request, call, roles, send, signed_in};

    fn me_request(cookie: Option<&str>) -> Request<Body> {
        let mut request = Request::builder().uri("/api/v1/auth/me");
        if let Some(cookie) = cookie {
            request = request.header(header::COOKIE, cookie);
        }
        request.body(Body::empty()).unwrap()
    }

    fn logout_request(origin: Option<&str>, cookie: &str) -> Request<Body> {
        let mut request = Request::builder()
            .method(Method::POST)
            .uri("/api/v1/auth/logout")
            .header(header::COOKIE, cookie);
        if let Some(origin) = origin {
            request = request.header(header::ORIGIN, origin);
        }
        request.body(Body::empty()).unwrap()
    }

    fn unauthenticated() -> serde_json::Value {
        serde_json::json!({ "code": "unauthenticated" })
    }

    #[tokio::test]
    async fn me_without_a_cookie_is_unauthenticated() {
        let (_dir, state) = test_support::state().await.unwrap();
        let sent = send(&state, me_request(None)).await.unwrap();
        assert_eq!(sent.status, StatusCode::UNAUTHORIZED);
        assert_eq!(sent.body, unauthenticated());
    }

    #[tokio::test]
    async fn me_with_an_unknown_session_is_unauthenticated() {
        let (_dir, state) = test_support::state().await.unwrap();
        let sent = send(&state, me_request(Some("mijhar_session=nope")))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn me_with_an_expired_session_is_unauthenticated() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_user, cookie) = signed_in(&state.pool, "a@x.com", Role::Viewer, -60)
            .await
            .unwrap();
        let sent = send(&state, me_request(Some(&cookie))).await.unwrap();
        assert_eq!(sent.status, StatusCode::UNAUTHORIZED);
        assert_eq!(sent.body, unauthenticated());
    }

    #[tokio::test]
    async fn me_matches_the_contract_shape() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (user, cookie) = signed_in(&state.pool, "Omar@X.com", Role::Admin, 3600)
            .await
            .unwrap();
        let sent = send(&state, me_request(Some(&cookie))).await.unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        let revision = sent.body["access_revision"].as_str().unwrap();
        assert_eq!(revision.len(), 64);
        assert!(revision.bytes().all(|b| b.is_ascii_hexdigit()));
        assert_eq!(
            sent.body,
            serde_json::json!({
                "access_revision": revision,
                "id": user.id,
                "email": "omar@x.com",
                "name": "Test",
                "role": "admin",
                "role_id": user.role_id,
                "role_name": "مدير",
                "has_password": false
            })
        );
    }

    /// The holder of a role learns its id and name, signing in by password
    /// too.
    #[tokio::test]
    async fn me_and_a_password_sign_in_name_the_role() {
        let (_dir, state) = test_support::state().await.unwrap();
        let role = roles::role(&state.pool, "المبيعات", &[], &[]).await;
        let (viewer, cookie) = roles::holder(&state.pool, "v@x.com", role).await;
        let expected = serde_json::json!({
            "id": viewer.id, "email": "v@x.com", "name": "Test", "role": "viewer",
            "role_id": role, "role_name": "المبيعات", "has_password": false
        });
        let sent = send(&state, me_request(Some(&cookie))).await.unwrap();
        let mut current = expected.clone();
        assert!(sent.body["access_revision"].is_string());
        current["access_revision"] = sent.body["access_revision"].clone();
        assert_eq!((sent.status, sent.body), (StatusCode::OK, current));

        let hash = state.hasher.hash("correct horse".to_owned()).await.unwrap();
        users::set_password_hash(&state.pool, viewer.id, &hash, None)
            .await
            .unwrap();
        let mut expected = expected;
        expected["has_password"] = true.into();
        let body = serde_json::json!({ "email": "v@x.com", "password": "correct horse" });
        let request = api_request(Method::POST, "/api/v1/auth/password", None, Some(body));
        let sent = send(&state, request).await.unwrap();
        assert_eq!((sent.status, sent.body), (StatusCode::OK, expected));
    }

    #[tokio::test]
    async fn a_new_name_at_the_provider_shows_in_me() {
        let (_dir, state) = test_support::state().await.unwrap();
        fixtures::user(&state.pool, "a@x.com", "Old Name", Role::Viewer)
            .await
            .unwrap();
        let claims = Identity {
            issuer: "https://accounts.google.com".to_owned(),
            subject: "sub-1".to_owned(),
            email: Some("a@x.com".to_owned()),
            email_verified: Some(true),
            hosted_domain: Some("x.com".to_owned()),
            name: Some("New Name".to_owned()),
        };
        let user = sign_in(&state.pool, &claims, &SignInRules::default())
            .await
            .unwrap();
        let cookie = session::start(&state.pool, user.id).await.unwrap();
        let header = format!("{}={}", cookie.name(), cookie.value());
        let sent = send(&state, me_request(Some(&header))).await.unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["name"], "New Name");
    }

    #[tokio::test]
    async fn after_an_unlink_a_new_sub_signs_in() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_admin, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let user = fixtures::user(&state.pool, "a@x.com", "", Role::Viewer)
            .await
            .unwrap();
        let claims = |sub: &str| Identity {
            issuer: "https://accounts.google.com".to_owned(),
            subject: sub.to_owned(),
            email: Some("a@x.com".to_owned()),
            email_verified: Some(true),
            hosted_domain: Some("x.com".to_owned()),
            name: None,
        };
        sign_in(&state.pool, &claims("sub-1"), &SignInRules::default())
            .await
            .unwrap();
        assert!(
            sign_in(&state.pool, &claims("sub-2"), &SignInRules::default())
                .await
                .is_err()
        );

        let uri = format!("/api/v1/admin/users/{}/unlink", user.id);
        let sent = call(&state, Method::POST, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        let relinked = sign_in(&state.pool, &claims("sub-2"), &SignInRules::default())
            .await
            .unwrap();
        assert_eq!(relinked.id, user.id);
        assert_eq!(relinked.oidc_sub.as_deref(), Some("sub-2"));
    }

    #[tokio::test]
    async fn post_without_origin_is_forbidden() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_user, cookie) = signed_in(&state.pool, "a@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let sent = send(&state, logout_request(None, &cookie)).await.unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert_eq!(sent.body, serde_json::json!({ "code": "forbidden" }));
        assert!(
            sessions::find_active(&state.pool, &super::stored_id("test-session-1"))
                .await
                .unwrap()
                .is_some()
        );
    }

    #[tokio::test]
    async fn post_with_a_foreign_origin_is_forbidden() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_user, cookie) = signed_in(&state.pool, "a@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        for origin in ["https://evil.example.com", "http://bi.example.com", "null"] {
            let sent = send(&state, logout_request(Some(origin), &cookie))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::FORBIDDEN, "{origin}");
        }
    }

    #[tokio::test]
    async fn logout_ends_the_session_and_clears_the_cookie() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_user, cookie) = signed_in(&state.pool, "a@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let sent = send(&state, logout_request(Some(PUBLIC_URL), &cookie))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NO_CONTENT);
        assert!(
            sent.set_cookies
                .iter()
                .any(|c| c.starts_with("mijhar_session=;") && c.contains("Max-Age=0")),
            "{:?}",
            sent.set_cookies
        );
        let after = send(&state, me_request(Some(&cookie))).await.unwrap();
        assert_eq!(after.status, StatusCode::UNAUTHORIZED);
    }
}
