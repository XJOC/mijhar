use axum::body::to_bytes;
use axum::extract::{FromRequestParts, State};
use axum::http::{Method, StatusCode, header};
use axum::response::Response;
use futures_util::StreamExt;
use serde_json::Value;
use tower::ServiceExt;

use super::{URI, World, questions, trash, world};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::test_support::api_request;

async fn pending() -> (World, Response) {
    let w = world().await;
    let question = questions::made(&w).await;
    trash::trash_question(&w.state.pool, question)
        .await
        .unwrap();
    let (board, _) = w.board(w.theirs, "Other folder").await;
    w.trash(board).await;
    let request = api_request(Method::GET, URI, Some(&w.builder), None);
    let response = crate::routes::router(w.state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "private, no-store"
    );
    (w, response)
}

async fn blocked(response: Response) {
    let mut data = response.into_body().into_data_stream();
    assert!(data.next().await.unwrap().is_err());
    assert!(data.next().await.is_none());
}

#[tokio::test]
async fn logout_after_headers_blocks_the_first_chunk() {
    let (w, response) = pending().await;
    sqlx::query("DELETE FROM sessions WHERE user_id <> ?")
        .bind(w.admin)
        .execute(&w.state.pool)
        .await
        .unwrap();
    blocked(response).await;
}

#[tokio::test]
async fn protecting_the_source_after_headers_blocks_the_first_chunk() {
    let (w, response) = pending().await;
    questions::protect(&w, w.database).await;
    blocked(response).await;
    assert!(super::listed(&w.state, &w.builder).await.is_empty());
}

#[tokio::test]
async fn unchanged_access_delivers_only_the_built_folder() {
    let (_w, response) = pending().await;
    let bytes = to_bytes(response.into_body(), 8192).await.unwrap();
    let body: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(body["truncated"], false);
    assert_eq!(body["items"].as_array().unwrap().len(), 1);
    assert_eq!(body["items"][0]["title"], "Orders");
}

#[tokio::test]
async fn session_reassigned_before_loading_build_permissions_is_refused() {
    let w = world().await;
    let request = api_request(Method::GET, URI, Some(&w.builder), None);
    let browser = BrowserAccess::from_request_parts(&mut request.into_parts().0, &w.state)
        .await
        .unwrap();
    sqlx::query("UPDATE sessions SET user_id = ? WHERE user_id = ?")
        .bind(w.admin)
        .bind(browser.user.id)
        .execute(&w.state.pool)
        .await
        .unwrap();
    let result = super::super::list(browser, State(w.state)).await;
    assert!(matches!(result, Err(AppError::Forbidden)));
}
