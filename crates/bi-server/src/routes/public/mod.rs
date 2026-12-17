//! `/public/*`: a dashboard and its cards for someone with no account. The
//! link's token is the only credential. None of these handlers takes
//! `CurrentUser`. A token never grants access to a protected dashboard.
//!
//! Every public answer carries the headers that keep the token out of other
//! sites' logs and out of search engines (`headers`), and nothing here logs
//! the path, which holds the token.

mod headers;
mod page;
mod run;

use axum::Router;
use axum::routing::{get, post};
use bi_store::repos::public_links;

use crate::auth::stored_id;
use crate::error::AppError;
use crate::rbac::content::unprotected_dashboard;
use crate::state::AppState;

pub(crate) use headers::{is_public_path, public_headers};

/// 32 random bytes as hex, as `auth::new_session_id` makes them.
const TOKEN_LEN: usize = 64;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/{token}", get(page::get))
        .route("/{token}/widgets/{id}/run", post(run::run))
}

/// A token as the server makes them. Anything else cannot be a link, so it
/// is refused before the database is read.
fn has_token_shape(token: &str) -> bool {
    token.len() == TOKEN_LEN
        && token
            .bytes()
            .all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'f'))
}

/// The link `token` opens, read from SQLite on every request so that a
/// cancelled link stops at the next one. A token that is malformed, unknown
/// or cancelled is the same `PublicLinkNotFound`. The link's minute counter
/// is charged here, so the page and the runs share the 120.
async fn open_link(state: &AppState, token: &str) -> Result<public_links::PublicLink, AppError> {
    if !has_token_shape(token) {
        return Err(AppError::PublicLinkNotFound);
    }
    let link = checked_link(state, &stored_id(token)).await?;
    state
        .link_rates
        .begin(link.id)
        .map_err(|retry_after| AppError::RateLimited { retry_after })?;
    Ok(link)
}

// A second lookup also catches a token revoked while the request was waiting.
// Only open_link charges the rate limit.
async fn checked_link(state: &AppState, hash: &str) -> Result<public_links::PublicLink, AppError> {
    let link = public_links::find_by_hash(&state.pool, hash)
        .await?
        .ok_or(AppError::PublicLinkNotFound)?;
    if !unprotected_dashboard(&state.pool, link.dashboard_id).await? {
        return Err(AppError::PublicLinkNotFound);
    }
    Ok(link)
}

#[cfg(test)]
mod relative_tests;
#[cfg(test)]
mod tests;
