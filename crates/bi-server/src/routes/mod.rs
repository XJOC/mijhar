mod health;

use axum::Router;
use axum::routing::get;

pub fn router() -> Router {
    Router::new().nest("/api/v1", api_v1())
}

fn api_v1() -> Router {
    Router::new().route("/health", get(health::health))
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::{Request, StatusCode};
    use tower::ServiceExt;

    use super::router;

    async fn status_of(path: &str) -> StatusCode {
        let request = Request::builder().uri(path).body(Body::empty()).unwrap();
        router().oneshot(request).await.unwrap().status()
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
