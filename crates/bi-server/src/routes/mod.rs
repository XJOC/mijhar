mod admin;
mod dashboards;
mod explorer;
mod health;
pub(crate) mod input;
mod preview;
mod widgets;
mod workspace;

use axum::Router;
use axum::middleware;
use axum::routing::{get, post};

use crate::auth;
use crate::state::AppState;

pub fn router(state: AppState) -> Router {
    Router::new()
        .nest("/api/v1", api_v1(&state))
        .with_state(state)
}

fn api_v1(state: &AppState) -> Router<AppState> {
    Router::new()
        .route("/health", get(health::health))
        .nest("/auth", auth::router())
        .nest("/admin", admin::router())
        .route("/workspace/tree", get(workspace::tree))
        .route("/dashboards/{id}", get(dashboards::get))
        .route("/widgets/{id}/run", post(widgets::run))
        .route("/widgets/{id}/export.csv", post(widgets::export))
        .route("/projects/{id}/preview-sql", post(preview::preview))
        .route("/projects/{id}/schema", get(explorer::schema))
        .route("/projects/{id}/tables/{table}/rows", get(explorer::rows))
        .route(
            "/projects/{id}/tables/{table}/export.csv",
            get(explorer::export),
        )
        .layer(middleware::from_fn_with_state(
            state.clone(),
            auth::require_same_origin,
        ))
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::{Request, StatusCode};
    use tower::ServiceExt;

    use super::router;
    use crate::test_support;

    async fn status_of(path: &str) -> StatusCode {
        let (_dir, state) = test_support::state().await.unwrap();
        let request = Request::builder().uri(path).body(Body::empty()).unwrap();
        router(state).oneshot(request).await.unwrap().status()
    }

    #[tokio::test]
    async fn health_is_served_under_api_v1() {
        assert_eq!(status_of("/api/v1/health").await, StatusCode::OK);
    }

    #[tokio::test]
    async fn unversioned_health_is_not_found() {
        assert_eq!(status_of("/health").await, StatusCode::NOT_FOUND);
    }
}
