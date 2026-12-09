use axum::extract::{NestedPath, Request, State};
use axum::http::{Method, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use crate::error::AppError;
use crate::routes::public;
use crate::state::AppState;

/// Rejects every request that may change state (anything but `GET` and
/// `HEAD`) unless its `Origin` is exactly the configured public URL. A
/// missing `Origin` is rejected too: browsers always send it on such
/// requests, so its absence means the request did not come from our page.
pub async fn require_same_origin(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Response {
    let safe = matches!(*request.method(), Method::GET | Method::HEAD);
    let same_origin = request
        .headers()
        .get(header::ORIGIN)
        .is_some_and(|origin| origin.as_bytes() == state.config.public_origin().as_bytes());
    if safe || same_origin {
        return next.run(request).await;
    }
    // A public path holds a link token, which must never reach a log. This
    // runs inside the nested `/api/v1` router, which strips its prefix from
    // the URI, so the whole path is put back together first.
    let nested = request
        .extensions()
        .get::<NestedPath>()
        .map_or("", NestedPath::as_str);
    let whole = format!("{nested}{}", request.uri().path());
    let path = if public::is_public_path(&whole) {
        "public"
    } else {
        request.uri().path()
    };
    tracing::warn!(method = %request.method(), path, "cross-origin request rejected");
    AppError::Forbidden.into_response()
}
