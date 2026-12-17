//! `GET /admin/trash`: what it holds for whom, where it stops, and that it
//! reads nothing for each entry.

use axum::body::to_bytes;
use axum::http::{Method, StatusCode};
use serde_json::{Value, json};
use tower::ServiceExt;

use super::{URI, listed, send, world};
use crate::test_support::counting::Counted;
use crate::test_support::{api_request, locks};

#[tokio::test]
async fn the_list_holds_the_folders_a_builder_builds_in_the_newest_first() {
    let w = world().await;
    let (first, _) = w.board(w.mine, "first").await;
    let (second, _) = w.board(w.mine, "second").await;
    let (other, _) = w.board(w.theirs, "other").await;
    for id in [first, second, other] {
        w.trash(id).await;
    }
    sqlx::query("UPDATE dashboards_all SET trashed_at = '2026-12-01 08:00:00' WHERE id = ?")
        .bind(first)
        .execute(&w.state.pool)
        .await
        .unwrap();

    let sent = send(&w.state, Method::GET, URI, &w.builder).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["truncated"], json!(false));
    assert_eq!(
        sent.body["items"][1],
        json!({
            "kind": "dashboard", "id": first, "folder_id": w.mine, "title": "first",
            "trashed_at": "2026-12-01 08:00:00", "delete_lock": null,
        })
    );
    assert_eq!(listed(&w.state, &w.builder).await, ["second", "first"]);
    let all = listed(&w.state, &w.admin_cookie).await;
    assert_eq!(all.len(), 3);
    assert_eq!(all[2], "first");
}

#[tokio::test]
async fn the_list_stops_at_500_and_says_so() {
    let w = world().await;
    sqlx::query(
        "INSERT INTO dashboards_all (folder_id, title, trashed_at) \
         WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500) \
         SELECT ?, 'd' || i, datetime('now') FROM n",
    )
    .bind(w.mine)
    .execute(&w.state.pool)
    .await
    .unwrap();
    let read = async |cookie: &str| {
        let request = api_request(Method::GET, URI, Some(cookie), None);
        let response = crate::routes::router(w.state.clone())
            .oneshot(request)
            .await
            .unwrap();
        // Past the size `send` reads.
        let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        let body: Value = serde_json::from_slice(&bytes).unwrap();
        (
            body["items"].as_array().unwrap().len(),
            body["truncated"].clone(),
        )
    };
    assert_eq!(read(&w.admin_cookie).await, (500, json!(false)));
    let (one_more, _) = w.board(w.mine, "one more").await;
    w.trash(one_more).await;
    assert_eq!(read(&w.admin_cookie).await, (500, json!(true)));
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(w.database)
        .execute(&w.state.pool)
        .await
        .unwrap();
    assert_eq!(read(&w.builder).await, (500, json!(false)));
    assert_eq!(read(&w.admin_cookie).await, (500, json!(true)));
}

#[tokio::test]
async fn the_list_takes_no_query_for_each_entry() {
    let w = world().await;
    let (first, card) = w.board(w.mine, "first").await;
    locks::alert_on(&w.state.pool, card, w.admin).await;
    w.trash(first).await;
    let counted = Counted::new(&w.state, "trash-count").await;
    // The first request on a new pool also opens connections.
    counted.statements(URI, &w.builder).await;
    let few = counted.statements(URI, &w.builder).await;
    assert!(few > 0, "the capture saw no statement");
    for _ in 0..6 {
        let (more, card) = w.board(w.mine, "more").await;
        locks::public_link(&w.state.pool, more, w.admin).await;
        locks::alert_on(&w.state.pool, card, w.admin).await;
        w.trash(more).await;
    }
    assert_eq!(counted.statements(URI, &w.builder).await, few);
}
