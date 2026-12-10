//! Counts the SQLite statements one request runs, from what `sqlx` logs.

use axum::body::{Body, to_bytes};
use axum::http::{Method, Request, StatusCode};
use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
use tower::ServiceExt;

use super::api_request;
use crate::log_capture::Capture;
use crate::state::AppState;

/// A state on a pool of its own over the same file, whose `sqlx` worker
/// threads are named so that only its statements are counted.
pub struct Counted {
    pub state: AppState,
    threads: &'static str,
}

impl Counted {
    /// `threads` must be a name no other test uses, or two tests running at
    /// once would count each other's statements.
    pub async fn new(state: &AppState, threads: &'static str) -> Self {
        let options = SqliteConnectOptions::new()
            .filename(&state.config.database_path)
            .foreign_keys(true)
            .thread_name(move |id| format!("{threads}-{id}"));
        let pool = SqlitePoolOptions::new()
            .max_connections(2)
            .connect_with(options)
            .await
            .unwrap();
        let state = AppState {
            pool,
            ..state.clone()
        };
        Self { state, threads }
    }

    /// The statements one `GET` of `uri` ran. The body is read to its end and
    /// thrown away, however large it is.
    pub async fn statements(&self, uri: &str, cookie: &str) -> usize {
        let request = api_request(Method::GET, uri, Some(cookie), None);
        self.statements_of(request).await
    }

    /// `statements` of any request that answers `200`.
    pub async fn statements_of(&self, request: Request<Body>) -> usize {
        let (capture, _guard) = Capture::start_for_threads(self.threads);
        let response = crate::routes::router(self.state.clone())
            .oneshot(request)
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        to_bytes(response.into_body(), usize::MAX).await.unwrap();
        capture.text().matches("sqlx::query").count()
    }
}
