use axum::Json;
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct HealthResponse {
    status: &'static str,
}

pub async fn health() -> Json<HealthResponse> {
    Json(HealthResponse { status: "ok" })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn body_matches_the_frontend_type() {
        let Json(body) = health().await;
        assert_eq!(
            serde_json::to_value(&body).unwrap(),
            serde_json::json!({ "status": "ok" })
        );
    }
}
