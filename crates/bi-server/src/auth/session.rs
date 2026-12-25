use std::time::Duration;

use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum_extra::extract::cookie::{Cookie, CookieJar};
use bi_store::models::User;
use bi_store::repos::sessions;
use sha2::{Digest, Sha256};
use sqlx::SqlitePool;
use sqlx::types::chrono::{NaiveDateTime, Utc};

use crate::auth::{cookie, hex};
use crate::error::AppError;
use crate::rbac;
use crate::state::AppState;

pub const SESSION_COOKIE: &str = "mijhar_session";
const SESSION_PATH: &str = "/";
const SESSION_TTL: Duration = Duration::from_secs(7 * 24 * 3600);
/// 256 bits: guessing a live session is out of reach.
const SESSION_ID_BYTES: usize = 32;
const MCP_PREFIX: &str = "mcp.";

/// The user behind a valid session cookie. Extracting it fails with
/// `401 unauthenticated` when the cookie is missing, unknown or expired, or
/// when the user has been deactivated.
#[derive(Debug, Clone)]
pub struct CurrentUser(pub User);

impl FromRequestParts<AppState> for CurrentUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let jar = CookieJar::from_headers(&parts.headers);
        let id = session_id(&jar)?;
        let session = sessions::find_active(&state.pool, &stored_id(id)).await?;
        Ok(Self(browser_session(id, session)?.user))
    }
}

fn session_id(jar: &CookieJar) -> Result<&str, AppError> {
    jar.get(SESSION_COOKIE)
        .map(Cookie::value)
        .ok_or(AppError::Unauthenticated)
}

fn browser_session<T>(id: &str, session: Option<T>) -> Result<T, AppError> {
    let session = session.ok_or(AppError::Unauthenticated)?;
    if id.starts_with(MCP_PREFIX) {
        return Err(AppError::Forbidden);
    }
    Ok(session)
}

pub(super) struct BrowserSession {
    pub(super) user: User,
    pub(super) revision: String,
    pub(super) admin: Option<sessions::AdminStamp>,
}

pub(super) async fn current_access(
    pool: &SqlitePool,
    jar: &CookieJar,
) -> Result<BrowserSession, AppError> {
    let id = session_id(jar)?;
    let stored = stored_id(id);
    let access = browser_session(id, sessions::find_active_access(pool, &stored).await?)?;
    let user = &access.session.user;
    // Fixed-width inputs and a separate domain keep this comparison value
    // distinct from the credential and its database lookup key.
    let digest = Sha256::new()
        .chain_update(b"mijhar/access-revision/v1")
        .chain_update(&stored)
        .chain_update(user.id.to_be_bytes())
        .chain_update(user.role_id.to_be_bytes())
        .chain_update([u8::from(matches!(user.role, bi_store::models::Role::Admin))])
        .chain_update(access.revision.to_be_bytes())
        .finalize();
    Ok(BrowserSession {
        admin: access.admin_stamp(stored),
        user: access.session.user,
        revision: hex::encode(&digest),
    })
}

/// A signed-in admin. Extract before reading the path or body so a viewer is
/// refused with `403 forbidden`.
#[derive(Debug, Clone)]
pub struct AdminUser(pub User);

impl FromRequestParts<AppState> for AdminUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let CurrentUser(user) = CurrentUser::from_request_parts(parts, state).await?;
        rbac::require_admin(user.role)?;
        Ok(Self(user))
    }
}

/// Stores a new session for `user_id` and returns the cookie that carries it.
pub async fn start(pool: &SqlitePool, user_id: i64) -> Result<Cookie<'static>, AppError> {
    let id = new_session_id()?;
    sessions::create(pool, &stored_id(&id), user_id, expiry()).await?;
    cookie::build(SESSION_COOKIE, id, SESSION_PATH, SESSION_TTL)
}

/// `start` for a password sign-in, whose check takes a while: refused when
/// the password of `user` was replaced meanwhile or the account disabled.
pub(super) async fn start_verified(
    pool: &SqlitePool,
    user: &User,
) -> Result<Cookie<'static>, AppError> {
    let verified = user.password_hash.as_deref();
    let verified = verified.ok_or(AppError::InvalidCredentials)?;
    let id = new_session_id()?;
    if !sessions::create_verified(pool, &stored_id(&id), user.id, verified, expiry()).await? {
        return Err(AppError::InvalidCredentials);
    }
    cookie::build(SESSION_COOKIE, id, SESSION_PATH, SESSION_TTL)
}

fn expiry() -> NaiveDateTime {
    Utc::now().naive_utc() + SESSION_TTL
}

/// Deletes the session named by the cookie, if any, and returns the jar with
/// the cookie removed. Without a session there is nothing to end, which is
/// not an error.
pub async fn end(pool: &SqlitePool, jar: CookieJar) -> Result<CookieJar, AppError> {
    if let Some(current) = jar.get(SESSION_COOKIE) {
        sessions::delete(pool, &stored_id(current.value())).await?;
    }
    Ok(jar.add(cookie::removal(SESSION_COOKIE, SESSION_PATH)))
}

/// The stored id of the session the request came with, if any.
pub(crate) fn current_stored_id(jar: &CookieJar) -> Option<String> {
    jar.get(SESSION_COOKIE).map(|c| stored_id(c.value()))
}

/// The value `sessions.id` holds for a cookie value: its SHA-256 in hex. A
/// public link token is stored the same way, as `public_links.token_hash`.
/// The cookie alone opens a session, so the database and its backups hold
/// nothing that does. The id is 256 random bits, so a fast unsalted hash is
/// enough; there is nothing to brute-force.
pub(crate) fn stored_id(cookie_value: &str) -> String {
    hex::encode(&Sha256::digest(cookie_value.as_bytes()))
}

/// 256 random bits as hex. Public link tokens are made the same way, so the
/// server has one generator for every secret a visitor carries.
pub(crate) fn new_session_id() -> Result<String, AppError> {
    let mut bytes = [0_u8; SESSION_ID_BYTES];
    getrandom::fill(&mut bytes).map_err(|_| AppError::Internal("system random source failed"))?;
    Ok(hex::encode(&bytes))
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::{Method, Request, StatusCode, header};
    use bi_store::models::Role;

    use super::*;
    use crate::test_support::fixtures;
    use crate::test_support::{self, PUBLIC_URL, call, send};
    use serde_json::json;

    #[test]
    fn session_ids_are_long_hex_and_distinct() {
        let a = new_session_id().unwrap();
        let b = new_session_id().unwrap();
        assert_eq!(a.len(), 64);
        assert!(a.bytes().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, b);
    }

    async fn stored_ids(pool: &SqlitePool) -> Vec<String> {
        sqlx::query_scalar("SELECT id FROM sessions")
            .fetch_all(pool)
            .await
            .unwrap()
    }

    fn me(cookie_value: &str) -> Request<Body> {
        Request::builder()
            .uri("/api/v1/auth/me")
            .header(header::COOKIE, format!("{SESSION_COOKIE}={cookie_value}"))
            .body(Body::empty())
            .unwrap()
    }

    async fn started(pool: &SqlitePool) -> String {
        let user = fixtures::user(pool, "a@x.com", "A", Role::Viewer)
            .await
            .unwrap();
        start(pool, user.id).await.unwrap().value().to_owned()
    }

    #[tokio::test]
    async fn the_database_keeps_the_hash_not_the_cookie() {
        let (_dir, state) = test_support::state().await.unwrap();
        let cookie = started(&state.pool).await;
        let stored = stored_ids(&state.pool).await;
        assert_eq!(stored, [stored_id(&cookie)]);
        assert_ne!(stored[0], cookie);
        assert_eq!(stored[0].len(), 64);
    }

    #[tokio::test]
    async fn the_stored_value_is_not_a_valid_cookie() {
        let (_dir, state) = test_support::state().await.unwrap();
        let cookie = started(&state.pool).await;
        let stored = stored_ids(&state.pool).await;
        let refused = send(&state, me(&stored[0])).await.unwrap();
        assert_eq!(refused.status, StatusCode::UNAUTHORIZED);
        let accepted = send(&state, me(&cookie)).await.unwrap();
        assert_eq!(accepted.status, StatusCode::OK);
    }

    #[tokio::test]
    async fn logout_deletes_the_row() {
        let (_dir, state) = test_support::state().await.unwrap();
        let cookie = started(&state.pool).await;
        let logout = Request::builder()
            .method(Method::POST)
            .uri("/api/v1/auth/logout")
            .header(header::ORIGIN, PUBLIC_URL)
            .header(header::COOKIE, format!("{SESSION_COOKIE}={cookie}"))
            .body(Body::empty())
            .unwrap();
        let sent = send(&state, logout).await.unwrap();
        assert_eq!(sent.status, StatusCode::NO_CONTENT);
        assert!(stored_ids(&state.pool).await.is_empty());
    }

    #[tokio::test]
    async fn even_an_existing_admin_connector_session_is_retired() {
        let (_dir, state) = test_support::state().await.unwrap();
        let admin = fixtures::user(&state.pool, "admin@x.com", "Admin", Role::Admin)
            .await
            .unwrap();
        let old = format!("{MCP_PREFIX}{}", new_session_id().unwrap());
        let end = Utc::now().naive_utc() + SESSION_TTL;
        sessions::create(&state.pool, &stored_id(&old), admin.id, end)
            .await
            .unwrap();
        let cookie = format!("{SESSION_COOKIE}={old}");
        for (method, path, status) in [
            (Method::GET, "auth/me", StatusCode::FORBIDDEN),
            (Method::GET, "workspace/tree", StatusCode::FORBIDDEN),
            (Method::GET, "projects/123/schema", StatusCode::FORBIDDEN),
            (Method::POST, "admin/drafts/preview", StatusCode::FORBIDDEN),
            (Method::POST, "admin/questions", StatusCode::FORBIDDEN),
            (Method::GET, "questions", StatusCode::FORBIDDEN),
            (Method::POST, "admin/drafts/import/a", StatusCode::FORBIDDEN),
        ] {
            let path = format!("/api/v1/{path}");
            let sent = call(&state, method, &path, &cookie, Some(json!({})))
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
}
