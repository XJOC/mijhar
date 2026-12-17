use axum::body::to_bytes;
use axum::http::{Method, StatusCode, header};
use axum::response::Response;
use futures_util::StreamExt;
use serde_json::{Value, json};
use tower::ServiceExt;

use crate::state::AppState;
use crate::test_support::{self, api_request, fixtures, roles};

async fn save(state: &AppState, withdraw_grants: bool) -> Response {
    let pool = &state.pool;
    let project = fixtures::project(pool, "sales", true).await;
    let other = fixtures::project(pool, "other", true).await;
    let board_folder = fixtures::folder(pool, "Boards", 0).await;
    let target = fixtures::folder(pool, "Questions", 1).await;
    let board = fixtures::dashboard(pool, board_folder.id, "Sales").await;
    let card = fixtures::widget(pool, board.id, project.id, "Total", 0).await;
    let grants = [(board_folder.id, true), (target.id, true)];
    let role = roles::role(pool, "Builders", &grants, &[project.id]).await;
    let (_, cookie) = roles::holder(pool, "builder@example.test", role).await;
    // Enable the real revision trigger even for a write on an unrelated source.
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other.id)
        .execute(pool)
        .await
        .unwrap();
    if withdraw_grants {
        // Change grants at the commit boundary without racing the response reader.
        sqlx::query(
            "CREATE TRIGGER withdraw_after_save AFTER UPDATE OF folder_id ON questions_all
             WHEN NEW.folder_id IS NOT NULL BEGIN
                DELETE FROM role_folders WHERE folder_id = NEW.folder_id
                    AND role_id = (SELECT id FROM roles WHERE name = 'Builders');
                DELETE FROM role_projects
                    WHERE role_id = (SELECT id FROM roles WHERE name = 'Builders');
             END",
        )
        .execute(pool)
        .await
        .unwrap();
    }
    let uri = format!("/api/v1/admin/widgets/{}/question", card.id);
    let body = json!({"folder_id": target.id});
    let request = api_request(Method::POST, &uri, Some(&cookie), Some(body));
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "private, no-store"
    );
    response
}

async fn read(response: Response) -> Value {
    let bytes = to_bytes(response.into_body(), 64 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

#[tokio::test]
async fn own_revision_change_still_delivers_the_saved_question() {
    let (_dir, state) = test_support::state().await.unwrap();
    let body = read(save(&state, false).await).await;
    assert_eq!(body["title"], "Total");
    assert_eq!(body["sql_query"], "SELECT 1");
    assert_eq!(body["question"]["open"], true);
}

#[tokio::test]
async fn saved_question_uses_current_sql_and_folder_grants() {
    let (_dir, state) = test_support::state().await.unwrap();
    let body = read(save(&state, true).await).await;
    assert!(body.get("sql_query").is_none());
    assert!(body.get("builder").is_none());
    assert_eq!(body["question"]["open"], false);
}

#[tokio::test]
async fn logout_after_save_headers_blocks_the_first_chunk() {
    let (_dir, state) = test_support::state().await.unwrap();
    let response = save(&state, false).await;
    sqlx::query("DELETE FROM sessions")
        .execute(&state.pool)
        .await
        .unwrap();
    let mut data = response.into_body().into_data_stream();
    assert!(data.next().await.unwrap().is_err());
    assert!(data.next().await.is_none());
}
