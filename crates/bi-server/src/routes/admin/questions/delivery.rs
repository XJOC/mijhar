use axum::extract::State;
use axum::response::Response;

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::routes::build::BuildUser;
use crate::routes::input::PathParams;
use crate::routes::questions;
use crate::state::AppState;

pub(super) async fn check_writer(
    state: &AppState,
    browser: &BrowserAccess,
    writer: &BuildUser,
) -> Result<(), AppError> {
    if browser.user != writer.user {
        return Err(AppError::Forbidden);
    }
    browser.recheck(&state.pool).await
}

pub(super) async fn answer(
    state: AppState,
    browser: BrowserAccess,
    id: i64,
) -> Result<Response, AppError> {
    // The write can advance the revision. Only the id crosses into the
    // normal read path, which checks folders, dependencies and delivery.
    let current = browser.after_write(&state.pool).await?;
    questions::get(current, State(state), PathParams(id)).await
}
