//! First-run setup and password sign-in (`/auth/methods`, `/auth/setup`,
//! `/auth/password`).

use axum::Json;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum_extra::extract::cookie::CookieJar;
use bi_store::StoreError;
use bi_store::models::User;
use bi_store::repos::users;
use serde::{Deserialize, Serialize};

use super::provider::Provider;
use super::{MeResponse, password, session};
use crate::error::AppError;
use crate::routes::input::{JsonBody, require};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub(super) struct Methods {
    /// No user exists yet, so the setup page is open.
    setup: bool,
    oidc: bool,
    password: bool,
}

pub(super) async fn methods(State(state): State<AppState>) -> Result<Json<Methods>, AppError> {
    let provider = Provider::load(&state).await?;
    let password = provider.password_enabled();
    Ok(Json(Methods {
        setup: password && users::is_empty(&state.pool).await?,
        password,
        oidc: provider.configured(),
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
    if !Provider::load(&state).await?.password_enabled() || !users::is_empty(&state.pool).await? {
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
    let me = MeResponse::from(user);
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
    headers: HeaderMap,
    JsonBody(input): JsonBody<Credentials>,
) -> Result<(CookieJar, Json<MeResponse>), AppError> {
    // Retired connector logins must never silently acquire a browser cookie.
    if headers
        .get_all("x-mijhar-client")
        .iter()
        .any(|value| value.as_bytes().eq_ignore_ascii_case(b"mcp"))
    {
        return Err(AppError::Forbidden);
    }
    if !Provider::load(&state).await?.password_enabled() {
        return Err(StoreError::NotFound.into());
    }
    if let Err(retry_after) = state.attempts.begin(&input.email) {
        tracing::info!("password sign-in refused: too many attempts");
        return Err(AppError::TooManyAttempts { retry_after });
    }
    let user = check(&state, &input).await?;
    // An administrator may have closed local sign-in during the password check.
    let _guard = state.confirmations.lock().await;
    if !Provider::load(&state).await?.password_enabled() {
        return Err(StoreError::NotFound.into());
    }
    // A password changed during that check ended every session it had opened.
    // A change writes under the same lock, so this read cannot miss it.
    if users::get(&state.pool, user.id).await?.password_hash != user.password_hash {
        return Err(AppError::InvalidCredentials);
    }
    state.attempts.succeeded(&input.email);
    tracing::info!(user_id = user.id, "signed in with a password");
    let cookie = session::start(&state.pool, user.id).await?;
    let me = MeResponse::from(user);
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
mod tests;
