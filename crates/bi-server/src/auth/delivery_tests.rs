use axum::body::{Body, Bytes};
use axum::extract::FromRequestParts;
use axum::http::{Method, StatusCode, header};
use axum::response::Response;
use bi_store::models::Role;
use futures_util::{StreamExt, stream};

use super::BrowserAccess;
use crate::error::AppError;
use crate::state::AppState;
use crate::test_support::{self, api_request, signed_in};

async fn access(state: &AppState) -> BrowserAccess {
    let (_, cookie) = signed_in(&state.pool, "reader@example.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let request = api_request(Method::GET, "/", Some(&cookie), None);
    BrowserAccess::from_request_parts(&mut request.into_parts().0, state)
        .await
        .unwrap()
}

fn download() -> Response {
    let chunks = [Bytes::from_static(b"id\n"), Bytes::from_static(b"42\n")];
    let data = stream::iter(chunks.map(Ok::<_, std::io::Error>));
    axum::http::Response::builder()
        .status(StatusCode::PARTIAL_CONTENT)
        .header(header::CACHE_CONTROL, "public")
        .header(header::CONTENT_TYPE, "text/csv")
        .header(header::CONTENT_DISPOSITION, "attachment")
        .header(header::CONTENT_LENGTH, "6")
        .body(Body::from_stream(data))
        .unwrap()
}

async fn revoke(state: &AppState) {
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(&state.pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn stale_access_is_denied_before_headers() {
    let (_dir, state) = test_support::state().await.unwrap();
    let access = access(&state).await;
    revoke(&state).await;
    assert!(matches!(
        access.deliver(&state.pool, download()).await,
        Err(AppError::Forbidden)
    ));
}

#[tokio::test]
async fn revision_change_after_headers_blocks_the_first_chunk() {
    let (_dir, state) = test_support::state().await.unwrap();
    let response = access(&state)
        .await
        .deliver(&state.pool, download())
        .await
        .unwrap();
    revoke(&state).await;
    let mut data = response.into_body().into_data_stream();
    assert!(data.next().await.unwrap().is_err());
    assert!(data.next().await.is_none());
}

#[tokio::test]
async fn logout_stops_an_active_download() {
    let (_dir, state) = test_support::state().await.unwrap();
    let response = access(&state)
        .await
        .deliver(&state.pool, download())
        .await
        .unwrap();
    let mut data = response.into_body().into_data_stream();
    assert_eq!(data.next().await.unwrap().unwrap(), "id\n");
    sqlx::query("DELETE FROM sessions")
        .execute(&state.pool)
        .await
        .unwrap();
    assert!(data.next().await.unwrap().is_err());
    assert!(data.next().await.is_none());
}

#[tokio::test]
async fn authorized_download_keeps_status_headers_and_chunk_boundaries() {
    let (_dir, state) = test_support::state().await.unwrap();
    let response = access(&state)
        .await
        .deliver(&state.pool, download())
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
    let headers = response.headers();
    assert_eq!(headers[header::CACHE_CONTROL], "private, no-store");
    assert_eq!(headers[header::CONTENT_TYPE], "text/csv");
    assert_eq!(headers[header::CONTENT_DISPOSITION], "attachment");
    assert_eq!(headers[header::CONTENT_LENGTH], "6");
    let mut data = response.into_body().into_data_stream();
    assert_eq!(data.next().await.unwrap().unwrap(), "id\n");
    assert_eq!(data.next().await.unwrap().unwrap(), "42\n");
    assert!(data.next().await.is_none());
}
