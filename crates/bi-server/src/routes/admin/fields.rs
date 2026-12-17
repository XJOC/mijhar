//! Field settings and review are scoped to the original administrator session.
mod catalog;
mod commit;
mod impact;
#[cfg(test)]
#[cfg(feature = "live-db")]
mod live_tests;
mod model;
mod plan;
mod requests;
pub(crate) mod reviews;
mod revoke;
mod snapshot;
#[cfg(test)]
mod tests;
mod write;

use axum::extract::{DefaultBodyLimit, rejection::JsonRejection};
use axum::http::{HeaderValue, header};
use axum::response::Response;
use axum::routing::{get, post};
use axum::{Json, Router, middleware};

use crate::error::AppError;
use crate::state::AppState;

pub(super) fn router() -> Router<AppState> {
    Router::new()
        .route(
            "/projects/{id}/fields",
            get(requests::settings).put(commit::confirm),
        )
        .route("/projects/{id}/fields/catalog", get(requests::choices))
        .route("/projects/{id}/fields/preview", post(requests::preview))
        .route("/projects/{id}/fields/revoke", post(commit::revoke))
        .route("/projects/{id}/fields/suspend", post(commit::suspend))
        .layer(DefaultBodyLimit::max(256 * 1024))
        .layer(middleware::map_response(private))
}

async fn private(mut response: Response) -> Response {
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, no-store"),
    );
    response
}

// Rejection details may include a review token or a physical name.
type Input<T> = Result<Json<T>, JsonRejection>;

fn input<T>(body: Input<T>) -> Result<T, AppError> {
    body.map(|Json(value)| value)
        .map_err(|_| AppError::InvalidInput)
}
