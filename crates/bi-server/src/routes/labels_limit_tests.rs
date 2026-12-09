//! What `PUT /admin/projects/:id/labels/:table` refuses: every limit of a
//! name, a label, a table and a project, and the edges that still pass.

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};

use super::labels_tests::{admin, orders, read_uri, request, write_uri};
use crate::test_support::{self, fixtures};

#[tokio::test]
async fn what_breaks_a_limit_is_invalid_input_and_changes_nothing() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let uri = write_uri(project.id, "orders");
    request(&state, Method::PUT, &uri, &cookie, orders()).await;

    let column = |name: &str, label: &str| json!({ "name": name, "label": label });
    let many: Vec<Value> = (0..1001).map(|i| column(&format!("c{i}"), "x")).collect();
    let bad = [
        json!({ "label": "", "columns": [] }),
        json!({ "label": "   ", "columns": [] }),
        json!({ "label": "a\nb", "columns": [] }),
        json!({ "label": "ب".repeat(61), "columns": [] }),
        json!({ "label": "A", "columns": [column("", "x")] }),
        json!({ "label": "A", "columns": [column(&"c".repeat(65), "x")] }),
        json!({ "label": "A", "columns": [column("c", "")] }),
        json!({ "label": "A", "columns": [column("c", "x"), column("c", "y")] }),
        json!({ "label": "A", "columns": many }),
        json!({ "label": "A" }),
        json!({ "columns": [] }),
        json!({ "label": "A", "columns": [], "extra": 1 }),
        json!({ "label": "A", "columns": [{ "name": "c", "label": "x", "extra": 1 }] }),
        json!({ "label": 5, "columns": [] }),
    ];
    for body in bad {
        let sent = request(&state, Method::PUT, &uri, &cookie, body.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{body}");
    }
    let long_table = write_uri(project.id, &"t".repeat(65));
    let sent = request(&state, Method::PUT, &long_table, &cookie, orders()).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);

    let sent = request(
        &state,
        Method::GET,
        &read_uri(project.id),
        &cookie,
        Value::Null,
    )
    .await;
    assert_eq!(sent.body["tables"][0]["label"], json!("الطلبات"));
    assert_eq!(sent.body["tables"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn the_edges_of_every_limit_are_accepted() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let project = fixtures::project(&state.pool, "alpha", true).await;
    // A thousand columns, kept short so the answer stays small.
    let many: Vec<Value> = (0..1000)
        .map(|i| json!({ "name": format!("c{i}"), "label": "x" }))
        .collect();
    let body = json!({ "label": "ب".repeat(60), "columns": many });
    let uri = write_uri(project.id, &"t".repeat(64));
    let sent = request(&state, Method::PUT, &uri, &cookie, body).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["columns"].as_array().unwrap().len(), 1000);

    let longest = json!({
        "label": null,
        "columns": [{ "name": "ع".repeat(64), "label": "ب".repeat(60) }]
    });
    let sent = request(
        &state,
        Method::PUT,
        &write_uri(project.id, "u"),
        &cookie,
        longest,
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
}

#[tokio::test]
async fn a_project_over_twenty_one_thousand_names_is_invalid_input() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let project = fixtures::project(&state.pool, "alpha", true).await;
    sqlx::query(
        "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 20999) \
         INSERT INTO schema_labels (project_id, table_name, column_name, label) \
         SELECT ?, 'bulk', 'c' || i, 'x' FROM n",
    )
    .bind(project.id)
    .execute(&state.pool)
    .await
    .unwrap();
    let one = json!({ "label": "A", "columns": [] });
    let sent = request(
        &state,
        Method::PUT,
        &write_uri(project.id, "a"),
        &cookie,
        one.clone(),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    let sent = request(
        &state,
        Method::PUT,
        &write_uri(project.id, "b"),
        &cookie,
        one,
    )
    .await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM schema_labels")
        .fetch_one(&state.pool)
        .await
        .unwrap();
    assert_eq!(total, 21000);
}
