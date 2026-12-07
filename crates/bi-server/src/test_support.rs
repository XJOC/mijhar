//! Helpers shared by the unit tests of several modules.

use std::error::Error;
use std::sync::Arc;
use std::time::Duration;

use axum::body::{Body, to_bytes};
use axum::http::{Method, Request, StatusCode, header};
use bi_store::models::{Role, User};
use bi_store::repos::{sessions, users};
use sqlx::SqlitePool;
use sqlx::types::chrono::Utc;
use tempfile::TempDir;
use tower::ServiceExt;

use crate::config::Config;
use crate::state::AppState;

pub type TestResult<T> = Result<T, Box<dyn Error>>;

pub const PUBLIC_URL: &str = "https://bi.example.com";

pub fn config(dir: &TempDir) -> TestResult<Config> {
    Ok(Config {
        bind_addr: "127.0.0.1:0".parse()?,
        database_path: dir.path().join("app.db"),
        public_url: PUBLIC_URL.parse()?,
        oidc: None,
        allowed_email_domains: Vec::new(),
    })
}

/// A state over a fresh database. The directory must outlive the pool.
pub async fn state() -> TestResult<(TempDir, AppState)> {
    let dir = tempfile::tempdir()?;
    let config = config(&dir)?;
    let pool = bi_store::db::open(&config.database_path).await?;
    let state = AppState {
        pool,
        config: Arc::new(config),
    };
    Ok((dir, state))
}

/// A user with a session that expires `ttl_secs` from now (negative means
/// already expired). Returns the user and the `Cookie` header value.
pub async fn signed_in(
    pool: &SqlitePool,
    email: &str,
    role: Role,
    ttl_secs: i64,
) -> TestResult<(User, String)> {
    let user = users::create(pool, email, "Test", role).await?;
    let id = format!("test-session-{}", user.id);
    let now = Utc::now().naive_utc();
    let delta = Duration::from_secs(ttl_secs.unsigned_abs());
    let expires_at = if ttl_secs < 0 {
        now - delta
    } else {
        now + delta
    };
    sessions::create(pool, &id, user.id, expires_at).await?;
    Ok((user, format!("mijhar_session={id}")))
}

/// Sends `request` through the full router and returns the status, the
/// `Location` and `Set-Cookie` headers and the body parsed as JSON (`Null` when empty).
pub async fn send(state: &AppState, request: Request<Body>) -> TestResult<Sent> {
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await?;
    let status = response.status();
    let set_cookies = response
        .headers()
        .get_all(header::SET_COOKIE)
        .iter()
        .map(|value| value.to_str().map(str::to_owned))
        .collect::<Result<_, _>>()?;
    let location = response
        .headers()
        .get(header::LOCATION)
        .map(|value| value.to_str().map(str::to_owned))
        .transpose()?;
    let bytes = to_bytes(response.into_body(), 64 * 1024).await?;
    let body = if bytes.is_empty() {
        serde_json::Value::Null
    } else {
        serde_json::from_slice(&bytes)?
    };
    Ok(Sent {
        status,
        location,
        set_cookies,
        body,
    })
}

/// A request as the web page sends it: same `Origin`, the session cookie
/// when given, and a JSON body when given.
pub fn api_request(
    method: Method,
    uri: &str,
    cookie: Option<&str>,
    body: Option<serde_json::Value>,
) -> Request<Body> {
    let mut request = Request::builder()
        .method(method)
        .uri(uri)
        .header(header::ORIGIN, PUBLIC_URL);
    if let Some(cookie) = cookie {
        request = request.header(header::COOKIE, cookie);
    }
    let body = match body {
        Some(json) => {
            request = request.header(header::CONTENT_TYPE, "application/json");
            Body::from(json.to_string())
        }
        None => Body::empty(),
    };
    request.body(body).unwrap()
}

/// Sends `api_request(...)` and returns what came back.
pub async fn call(
    state: &AppState,
    method: Method,
    uri: &str,
    cookie: &str,
    body: Option<serde_json::Value>,
) -> TestResult<Sent> {
    send(state, api_request(method, uri, Some(cookie), body)).await
}

#[derive(Debug)]
pub struct Sent {
    pub status: StatusCode,
    pub location: Option<String>,
    pub set_cookies: Vec<String>,
    pub body: serde_json::Value,
}
