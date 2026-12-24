//! Helpers shared by the unit tests of several modules.

pub mod cards;
pub use cards::{SECRET_KEY, state_with_key};
pub mod counting;
pub mod fixtures;
pub mod locks;
mod queue;
pub use queue::queued;
pub mod reports;
pub mod roles;
pub mod smtp;

use std::error::Error;
use std::time::Duration;

use axum::body::{Body, to_bytes};
use axum::http::{Method, Request, StatusCode, header};
use bi_store::models::{Role, User};
use bi_store::repos::sessions;
use sqlx::SqlitePool;
use sqlx::types::chrono::Utc;
use tempfile::TempDir;
use tower::ServiceExt;

use crate::config::Config;
use crate::query::cache::{Owner, generation};
use crate::query::filters::FilterValues;
use crate::routes::card::Card;
use crate::routes::widgets::Target;
use crate::state::AppState;

pub type TestResult<T> = Result<T, Box<dyn Error>>;

pub const PUBLIC_URL: &str = "https://bi.example.com";

/// Return the original lookup key so edits can be checked against the entry they invalidate.
pub(crate) async fn warm_widget(
    state: &AppState,
    owner: Owner,
    values: FilterValues,
    output: bi_engine::limits::Output,
) -> (i64, FilterValues) {
    let revision = generation(&state.pool).await.unwrap();
    let card = Card::load(&state.pool, owner.widget_id).await.unwrap();
    let target = Target::of(state, &card).await.unwrap();
    let key = target.cache_values(&values).unwrap();
    state.cache.keep_at(revision, owner, key.clone(), output);
    (revision, key)
}

pub fn config(dir: &TempDir) -> TestResult<Config> {
    Ok(Config {
        bind_addr: "127.0.0.1:0".parse()?,
        database_path: dir.path().join("app.db"),
        public_url: PUBLIC_URL.parse()?,
        oidc: None,
        allowed_email_domains: Vec::new(),
        max_concurrent_queries: 4,
        secret_key: None,
        mail: None,
        utc_offset: crate::dates::UtcOffset::UTC,
    })
}

/// A state over a fresh database. The directory must outlive the pool.
pub async fn state() -> TestResult<(TempDir, AppState)> {
    let dir = tempfile::tempdir()?;
    let config = config(&dir)?;
    let pool = bi_store::db::open(&config.database_path).await?;
    Ok((dir, AppState::new(pool, config)))
}

/// A state over a fresh database whose environment sets `ALLOWED_EMAIL_DOMAINS`
/// to `domains`, and the identity provider when `oidc` is set.
pub async fn state_with_sign_in(domains: &[&str], oidc: bool) -> TestResult<(TempDir, AppState)> {
    let dir = tempfile::tempdir()?;
    let mut config = config(&dir)?;
    config.allowed_email_domains = domains.iter().map(|domain| (*domain).to_owned()).collect();
    if oidc {
        config.oidc = Some(crate::config::OidcConfig {
            only: false,
            issuer: openidconnect::IssuerUrl::new("https://accounts.google.com".to_owned())?,
            client_id: openidconnect::ClientId::new("client".to_owned()),
            client_secret: openidconnect::ClientSecret::new("secret".to_owned()),
        });
    }
    let pool = bi_store::db::open(&config.database_path).await?;
    Ok((dir, AppState::new(pool, config)))
}

/// A user with a session that expires `ttl_secs` from now (negative means
/// already expired). Returns the user and the `Cookie` header value.
pub async fn signed_in(
    pool: &SqlitePool,
    email: &str,
    role: Role,
    ttl_secs: i64,
) -> TestResult<(User, String)> {
    let user = fixtures::user(pool, email, "Test", role).await?;
    let id = format!("test-session-{}", user.id);
    let now = Utc::now().naive_utc();
    let delta = Duration::from_secs(ttl_secs.unsigned_abs());
    let expires_at = if ttl_secs < 0 {
        now - delta
    } else {
        now + delta
    };
    sessions::create(pool, &crate::auth::stored_id(&id), user.id, expires_at).await?;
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
    let retry_after = response
        .headers()
        .get(header::RETRY_AFTER)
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
        retry_after,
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
    pub retry_after: Option<String>,
    pub set_cookies: Vec<String>,
    pub body: serde_json::Value,
}
