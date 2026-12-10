//! A saved question and the trash: one on a trashed dashboard is still in
//! use, and one in the trash is gone from every route.

use axum::http::{Method, StatusCode};
use bi_store::repos::trash;
use serde_json::{Value, json};

use super::{World, not_found, restore_uri, send, world};
use crate::test_support::call;

fn input(w: &World) -> Value {
    json!({
        "folder_id": w.mine, "project_id": w.database, "title": "Orders",
        "chart_type": "table", "sql_query": "SELECT 1",
        "visual_config": { "x": null, "y": [] }, "filters": []
    })
}

/// A saved question made by the admin.
async fn made(w: &World) -> i64 {
    let uri = "/api/v1/admin/questions";
    let sent = call(&w.state, Method::POST, uri, &w.admin_cookie, Some(input(w)))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    sent.body["id"].as_i64().unwrap()
}

fn placing(dashboard: i64, question: i64) -> Value {
    json!({
        "dashboard_id": dashboard, "question_id": question,
        "position": 1, "width": 2, "height": 2, "tab_id": null
    })
}

#[tokio::test]
async fn one_on_a_trashed_dashboard_is_still_in_use() {
    let w = world().await;
    let question = made(&w).await;
    let (board, _) = w.board(w.mine, "d").await;
    let place = placing(board, question);
    let uri = "/api/v1/admin/widgets";
    let sent = call(&w.state, Method::POST, uri, &w.builder, Some(place))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    w.trash(board).await;

    let page = format!("/api/v1/questions/{question}");
    let sent = send(&w.state, Method::GET, &page, &w.builder).await;
    assert_eq!(
        (
            &sent.body["trashed_dashboards"],
            &sent.body["dashboards"],
            &sent.body["hidden_dashboards"]
        ),
        (&json!(1), &json!([]), &json!(0))
    );
    // The list still counts it.
    let list = send(&w.state, Method::GET, "/api/v1/questions", &w.builder).await;
    assert_eq!(list.body[0]["dashboard_count"], json!(1));
    let delete = format!("/api/v1/admin/questions/{question}");
    let sent = send(&w.state, Method::DELETE, &delete, &w.builder).await;
    assert_eq!(
        (sent.status, sent.body),
        (StatusCode::CONFLICT, json!({ "code": "question_in_use" }))
    );

    // Deleted for good, the dashboard lets it go.
    let uri = format!("/api/v1/admin/trash/dashboard/{board}");
    let sent = send(&w.state, Method::DELETE, &uri, &w.builder).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    let sent = send(&w.state, Method::GET, &page, &w.builder).await;
    assert_eq!(sent.body["trashed_dashboards"], json!(0));
    let sent = send(&w.state, Method::DELETE, &delete, &w.builder).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
}

/// Every route of the question by its id is `404`, to whoever asks.
async fn gone_by_id(w: &World, question: i64) {
    let page = format!("/api/v1/questions/{question}");
    let write = format!("/api/v1/admin/questions/{question}");
    let none = json!({ "filters": {} });
    let routes = [
        (Method::GET, page.clone(), None),
        (Method::POST, format!("{page}/run"), Some(none)),
        (Method::GET, format!("{page}/filters/city/values"), None),
        (Method::PUT, write.clone(), Some(input(w))),
        (Method::DELETE, write, None),
    ];
    for (method, uri, body) in routes {
        for cookie in [&w.admin_cookie, &w.builder] {
            let sent = call(&w.state, method.clone(), &uri, cookie, body.clone())
                .await
                .unwrap();
            assert_eq!(
                (sent.status, sent.body),
                (StatusCode::NOT_FOUND, not_found()),
                "{method} {uri}"
            );
        }
    }
}

/// No list, index or count has it, and no card places it.
async fn in_no_list(w: &World, dashboard: i64, question: i64) {
    for (uri, pointer) in [
        ("/api/v1/questions".to_owned(), ""),
        (format!("/api/v1/questions?folder_id={}", w.mine), ""),
        ("/api/v1/search/index".to_owned(), "/questions"),
    ] {
        let sent = send(&w.state, Method::GET, &uri, &w.admin_cookie).await;
        assert_eq!(sent.body.pointer(pointer), Some(&json!([])), "{uri}");
    }
    let tree = "/api/v1/workspace/tree";
    let sent = send(&w.state, Method::GET, tree, &w.admin_cookie).await;
    assert_eq!(sent.body["projects"][0]["question_count"], json!(0));
    let uri = "/api/v1/admin/widgets";
    let place = placing(dashboard, question);
    let sent = call(&w.state, Method::POST, uri, &w.admin_cookie, Some(place))
        .await
        .unwrap();
    assert_eq!(
        (sent.status, sent.body),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            json!({ "code": "invalid_input" })
        )
    );
}

#[tokio::test]
async fn one_in_the_trash_is_gone_from_every_route_and_comes_back() {
    let w = world().await;
    let question = made(&w).await;
    let (board, _) = w.board(w.mine, "d").await;
    let page = format!("/api/v1/questions/{question}");
    let before = send(&w.state, Method::GET, &page, &w.admin_cookie).await;
    let delete = format!("/api/v1/admin/questions/{question}");
    let sent = send(&w.state, Method::DELETE, &delete, &w.builder).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT, "{}", sent.body);

    gone_by_id(&w, question).await;
    in_no_list(&w, board, question).await;
    let listed = send(&w.state, Method::GET, "/api/v1/admin/trash", &w.builder).await;
    let item = &listed.body["items"][0];
    assert_eq!(
        (&item["kind"], &item["id"], &item["delete_lock"]),
        (&json!("question"), &json!(question), &Value::Null)
    );

    let restore = restore_uri("question", question);
    let sent = send(&w.state, Method::POST, &restore, &w.builder).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    let after = send(&w.state, Method::GET, &page, &w.admin_cookie).await;
    assert_eq!(after.body, before.body);
    let sent = send(&w.state, Method::POST, &restore, &w.builder).await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    let left = trash::list(&w.state.pool, &[w.mine], 10).await.unwrap();
    assert!(left.is_empty());
}
