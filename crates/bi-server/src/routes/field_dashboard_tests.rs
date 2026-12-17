use crate::test_support::{self, call, fixtures, signed_in};
use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::questions;
use serde_json::json;

#[tokio::test]
async fn protected_board_and_question_keep_independent_folders() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let library = fixtures::folder(pool, "Library", 0).await.id;
    let boards = fixtures::folder(pool, "Boards", 1).await.id;
    let main = fixtures::project(pool, "main", true).await.id;
    let other = fixtures::project(pool, "other", true).await.id;
    let filter = fixtures::values_filter("city", other, "SELECT 2");
    let board = fixtures::dashboard_with_filters(pool, boards, vec![filter])
        .await
        .id;
    let card = fixtures::widget(pool, board, main, "Shared", 0).await;
    questions::save_card(pool, card.id, library, &[])
        .await
        .unwrap();
    let q = questions::list(pool, &[library]).await.unwrap()[0].id;
    fixtures::grant_folder(pool, user.id, boards).await;
    fixtures::grant_database(pool, user.id, other).await;
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other)
        .execute(pool)
        .await
        .unwrap();
    let read = async |path: &str| {
        call(&state, Method::GET, path, &cookie, None)
            .await
            .unwrap()
    };
    let uri = format!("/api/v1/dashboards/{board}");
    for path in [&uri, &format!("{uri}?peek=1")] {
        let denied = read(path).await;
        assert_eq!(denied.status, StatusCode::FORBIDDEN);
        assert_eq!(denied.body, json!({"code":"forbidden"}));
    }
    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, 'all', NULL)")
        .bind(fixtures::role_id(pool, &format!("own {}", user.id)).await)
        .bind(other)
        .execute(pool)
        .await
        .unwrap();
    let page = read(&uri).await;
    assert_eq!(page.status, StatusCode::OK);
    assert_eq!(
        page.body["widgets"][0]["question"],
        json!({"id":q,"open":false})
    );
    assert_eq!(
        read(&format!("/api/v1/questions/{q}")).await.status,
        StatusCode::FORBIDDEN
    );
}

#[tokio::test]
async fn a_revision_change_before_the_body_prevents_delivery_and_visit() {
    use axum::http::header;
    use tower::ServiceExt;

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Boards", 0).await.id;
    fixtures::grant_folder(pool, user.id, folder).await;
    let board = fixtures::dashboard(pool, folder, "Orders").await.id;
    let uri = format!("/api/v1/dashboards/{board}");
    let request = test_support::api_request(Method::GET, &uri, Some(&cookie), None);
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "private, no-store"
    );
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(pool)
        .await
        .unwrap();
    assert!(
        axum::body::to_bytes(response.into_body(), 64 * 1024)
            .await
            .is_err()
    );
    assert!(
        bi_store::repos::recent_views::list(pool, user.id)
            .await
            .unwrap()
            .is_empty()
    );
}
