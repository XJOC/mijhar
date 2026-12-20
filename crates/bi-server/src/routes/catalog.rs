pub(crate) mod calculation;
pub(crate) mod derived;
pub(crate) mod metrics;
pub(crate) mod models;
pub(crate) mod placement;
pub(crate) mod review;
pub(crate) mod source;
mod types;

use axum::Router;
use axum::extract::DefaultBodyLimit;
use axum::routing::{get, post};

pub(crate) use self::types::*;
use crate::state::AppState;

pub(super) fn router() -> Router<AppState> {
    Router::new()
        .route("/models", get(models::list))
        .route("/models/preview", post(models::preview))
        .route("/models/apply", post(models::apply))
        .route("/models/stop", post(models::stop))
        .route("/questions", get(derived::list).post(derived::save))
        .route("/questions/{id}/run", post(derived::run))
        .route("/metrics", get(metrics::list))
        .route("/metrics/preview", post(metrics::preview))
        .route("/metrics/apply", post(metrics::apply))
        .route("/discard", post(review::discard))
        .route("/place", post(placement::place))
        .layer(DefaultBodyLimit::max(64 * 1024))
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use serde_json::json;

    use crate::test_support::{self, api_request, call, send, signed_in};

    #[tokio::test]
    async fn lists_reject_missing_or_mixed_scopes() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_, cookie) = signed_in(&state.pool, "author@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        for path in [
            "/api/v1/catalog/models?project_id=1",
            "/api/v1/catalog/models?project_id=1&folder_id=2&model_id=3",
            "/api/v1/catalog/questions?model_id=3&folder_id=2&model_source_id=1",
            "/api/v1/catalog/metrics?model_id=3&folder_id=2&folder_id=4",
        ] {
            let sent = call(&state, Method::GET, path, &cookie, None)
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{path}");
        }
    }

    #[tokio::test]
    async fn json_limit_counts_bytes_even_when_only_whitespace_is_added() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_, cookie) = signed_in(&state.pool, "admin@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        let path = "/api/v1/catalog/discard";
        let body = json!({"review_id": "a".repeat(64)});
        for (size, expected) in [
            (65_536, StatusCode::NO_CONTENT),
            (65_537, StatusCode::UNPROCESSABLE_ENTITY),
        ] {
            let mut request = api_request(Method::POST, path, Some(&cookie), Some(body.clone()));
            let mut padded = body.to_string();
            padded.push_str(&" ".repeat(size - padded.len()));
            assert_eq!(padded.len(), size);
            *request.body_mut() = Body::from(padded);
            let sent = send(&state, request).await.unwrap();
            assert_eq!(sent.status, expected, "{size}");
        }
    }
}
