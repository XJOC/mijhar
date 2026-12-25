//! `PUT /me/password`: a person changes their own password.

use axum::extract::State;
use axum::http::StatusCode;
use axum_extra::extract::cookie::CookieJar;
use bi_store::repos::users::{self, PasswordReplaced};
use serde::Deserialize;

use crate::auth::{CurrentUser, current_stored_id, password};
use crate::error::AppError;
use crate::routes::input::JsonBody;
use crate::state::AppState;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Change {
    current: String,
    password: String,
}

pub(crate) async fn change(
    CurrentUser(user): CurrentUser,
    jar: CookieJar,
    State(state): State<AppState>,
    JsonBody(input): JsonBody<Change>,
) -> Result<StatusCode, AppError> {
    let session = current_stored_id(&jar).ok_or(AppError::Unauthenticated)?;
    let stored = user.password_hash.ok_or(AppError::Conflict)?;
    password::validate(&input.password)?;
    // The counter of sign-in, so this route is no second door to guess through.
    if let Err(retry_after) = state.attempts.begin(&user.email) {
        tracing::info!(
            user_id = user.id,
            "password change refused: too many attempts"
        );
        return Err(AppError::TooManyAttempts { retry_after });
    }
    let right = password::within_limit(&input.current)
        && state
            .hasher
            .verify(input.current, Some(stored.clone()))
            .await?;
    if !right {
        return Err(AppError::WrongPassword);
    }
    let hash = state.hasher.hash(input.password).await?;
    // Held so a sign-in with the old password cannot open a session after this.
    let _guard = state.confirmations.lock().await;
    match users::replace_password_hash(&state.pool, user.id, &stored, &hash, &session).await? {
        PasswordReplaced::Done => {}
        PasswordReplaced::SessionEnded => return Err(AppError::Unauthenticated),
        PasswordReplaced::Stale => return Err(AppError::Conflict),
    }
    state.attempts.succeeded(&user.email);
    tracing::info!(user_id = user.id, "password changed by its owner");
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests;
