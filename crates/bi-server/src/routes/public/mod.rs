//! `/public/*`: a dashboard and its cards for someone with no account. The
//! link's token is the only credential. None of these handlers takes
//! `CurrentUser`. A token never grants access to a protected dashboard.
//!
//! Every public answer carries the headers that keep the token out of other
//! sites' logs and out of search engines (`headers`), and nothing here logs
//! the path, which holds the token.

mod delivery;
mod headers;
mod page;
mod run;

use axum::Router;
use axum::routing::{get, post};
use bi_store::repos::public_links;

use crate::auth::stored_id;
use crate::error::AppError;
use crate::state::AppState;
use delivery::Delivery;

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
async fn open_link(state: &AppState, token: &str) -> Result<Delivery, AppError> {
    if !has_token_shape(token) {
        return Err(AppError::PublicLinkNotFound);
    }
    let revision = crate::query::cache::generation(&state.pool).await?;
    let link = public_links::find_by_hash(&state.pool, &stored_id(token))
        .await?
        .ok_or(AppError::PublicLinkNotFound)?;
    let access = Delivery { link, revision };
    access.recheck(&state.pool).await?;
    state
        .link_rates
        .begin(access.link.id)
        .map_err(|retry_after| AppError::RateLimited { retry_after })?;
    Ok(access)
}

#[cfg(test)]
mod board_link_tests;
#[cfg(test)]
mod field_tests;
#[cfg(test)]
mod relative_tests;
#[cfg(test)]
mod tests;
