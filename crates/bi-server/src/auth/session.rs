use std::fmt::Write as _;
use std::time::Duration;

use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum_extra::extract::cookie::{Cookie, CookieJar};
use bi_store::models::User;
use bi_store::repos::sessions;
use sqlx::SqlitePool;
use sqlx::types::chrono::Utc;

use crate::auth::cookie;
use crate::error::AppError;
use crate::rbac;
use crate::state::AppState;

pub const SESSION_COOKIE: &str = "mijhar_session";
const SESSION_PATH: &str = "/";
const SESSION_TTL: Duration = Duration::from_secs(7 * 24 * 3600);
/// 256 bits: guessing a live session is out of reach.
const SESSION_ID_BYTES: usize = 32;

/// The user behind a valid session cookie. Extracting it fails with
/// `401 unauthenticated` when the cookie is missing, unknown or expired, or
/// when the user has been deactivated.
#[derive(Debug, Clone)]
pub struct CurrentUser(pub User);

impl FromRequestParts<AppState> for CurrentUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let jar = CookieJar::from_headers(&parts.headers);
        let id = jar
            .get(SESSION_COOKIE)
            .map(Cookie::value)
            .ok_or(AppError::Unauthenticated)?;
        let session = sessions::find_active(&state.pool, id)
            .await?
            .ok_or(AppError::Unauthenticated)?;
        Ok(Self(session.user))
    }
}

/// A signed-in admin. Every `/admin/*` handler takes it first, so a viewer is
/// refused with `403 forbidden` before the path or body is read.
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
    let expires_at = Utc::now().naive_utc() + SESSION_TTL;
    sessions::create(pool, &id, user_id, expires_at).await?;
    cookie::build(SESSION_COOKIE, id, SESSION_PATH, SESSION_TTL)
}

/// Deletes the session named by the cookie, if any, and returns the jar with
/// the cookie removed. Without a session there is nothing to end, which is
/// not an error.
pub async fn end(pool: &SqlitePool, jar: CookieJar) -> Result<CookieJar, AppError> {
    if let Some(current) = jar.get(SESSION_COOKIE) {
        sessions::delete(pool, current.value()).await?;
    }
    Ok(jar.add(cookie::removal(SESSION_COOKIE, SESSION_PATH)))
}

fn new_session_id() -> Result<String, AppError> {
    let mut bytes = [0_u8; SESSION_ID_BYTES];
    getrandom::fill(&mut bytes).map_err(|_| AppError::Internal("system random source failed"))?;
    let mut id = String::with_capacity(SESSION_ID_BYTES * 2);
    for byte in bytes {
        // Writing to a `String` cannot fail.
        let _ = write!(id, "{byte:02x}");
    }
    Ok(id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn session_ids_are_long_hex_and_distinct() {
        let a = new_session_id().unwrap();
        let b = new_session_id().unwrap();
        assert_eq!(a.len(), 64);
        assert!(a.bytes().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, b);
    }
}
