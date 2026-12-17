use axum::http::{Method, StatusCode, header};
use axum::response::Response;
use bi_store::models::Role;
use bi_store::repos::questions;
use futures_util::StreamExt;
use serde_json::{Value, json};
use tower::ServiceExt;

use crate::state::AppState;
use crate::test_support::{self, api_request, fixtures, signed_in};

const URI: &str = "/api/v1/admin/questions";

async fn setup(state: &AppState) -> (String, Value) {
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "writer@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Library", 0).await.id;
    let project = fixtures::project(pool, "Sales", true).await.id;
    // Exercise the revision bump on the writer's own insert and update.
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(project)
        .execute(pool)
        .await
        .unwrap();
    let body = json!({
        "folder_id": folder, "title": "Orders", "chart_type": "table",
        "project_id": project, "sql_query": "SELECT 1",
        "visual_config": {"x": null, "y": []}, "filters": []
    });
    (cookie, body)
}

async fn assert_blocked(response: Response, status: StatusCode) {
    assert_eq!(response.status(), status);
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "private, no-store"
    );
    let mut data = response.into_body().into_data_stream();
    assert!(data.next().await.unwrap().is_err());
    assert!(data.next().await.is_none());
}

#[tokio::test]
async fn logout_before_first_chunk_blocks_create_but_keeps_the_write() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, body) = setup(&state).await;
    let folder = body["folder_id"].as_i64().unwrap();
    let request = api_request(Method::POST, URI, Some(&cookie), Some(body));
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    sqlx::query("DELETE FROM sessions")
        .execute(&state.pool)
        .await
        .unwrap();
    assert_blocked(response, StatusCode::CREATED).await;
    let saved = questions::list(&state.pool, &[folder]).await.unwrap();
    assert_eq!(saved.len(), 1);
    assert_eq!(saved[0].title, "Orders");
}

#[tokio::test]
async fn own_revision_allows_save_but_later_revision_blocks_update_body() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, mut body) = setup(&state).await;
    let saved = test_support::call(&state, Method::POST, URI, &cookie, Some(body.clone()))
        .await
        .unwrap();
    assert_eq!(saved.status, StatusCode::CREATED);
    assert_eq!(saved.body["sql_query"], "SELECT 1");
    let id = saved.body["id"].as_i64().unwrap();
    let uri = format!("{URI}/{id}");
    body["title"] = json!("Updated");
    let request = api_request(Method::PUT, &uri, Some(&cookie), Some(body));
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(&state.pool)
        .await
        .unwrap();
    assert_blocked(response, StatusCode::OK).await;
    assert_eq!(
        questions::get(&state.pool, id).await.unwrap().title,
        "Updated"
    );
}

#[tokio::test]
async fn source_suspended_at_insert_denies_the_fresh_read() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, body) = setup(&state).await;
    let folder = body["folder_id"].as_i64().unwrap();
    sqlx::query(
        "CREATE TRIGGER suspend_at_insert AFTER INSERT ON questions_all
         BEGIN
             UPDATE field_sources SET suspended = 1 WHERE project_id = NEW.project_id;
         END",
    )
    .execute(&state.pool)
    .await
    .unwrap();
    let response = test_support::call(&state, Method::POST, URI, &cookie, Some(body))
        .await
        .unwrap();
    assert_eq!(response.status, StatusCode::FORBIDDEN);
    assert_eq!(
        questions::list(&state.pool, &[folder]).await.unwrap().len(),
        1
    );
}
