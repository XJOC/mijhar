use axum::http::{Method, StatusCode};
use serde_json::{Value, json};

use super::questions::{QUESTIONS, question_body, question_uri};
use super::sql::{assert_refused, queried, sql_body, sql_preview};
use super::*;

async fn set_level(w: &World, limited: bool) {
    let uri = format!("/api/v1/admin/roles/{}", w.builder_role);
    let body = json!({
        "name":"Builders",
        "folders":[{"folder_id":w.sales_folder,"can_build":true}],
        "databases":[{"project_id":w.sales,"builder_only":limited},{"project_id":w.hr}]
    });
    let sent = w.send(&w.admin, Method::PUT, &uri, Some(body)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let tree = w.builds(Method::GET, "/api/v1/workspace/tree", None).await;
    let dbs = tree.body["databases"].as_array().unwrap();
    let db = dbs.iter().find(|d| d["id"] == w.sales).unwrap();
    assert_eq!(db["builder_only"].as_bool().unwrap_or(false), limited);
}

#[tokio::test]
async fn structured_questions_save_and_reopen_with_the_same_role_on_the_next_request() {
    let w = world().await;
    set_level(&w, true).await;
    let mut body = question_body(w.sales_folder, w.sales, "");
    body["builder"] = question();
    let created = w.builds(Method::POST, QUESTIONS, Some(body.clone())).await;
    assert_eq!(created.status, StatusCode::CREATED, "{created:?}");
    assert_eq!(created.body["builder"], question());
    assert!(created.body.get("sql_query").is_none());
    let uri = question_uri(created.body["id"].as_i64().unwrap());
    body["builder"]["limit"] = json!(10);
    let changed = w.builds(Method::PUT, &uri, Some(body)).await;
    assert_eq!(changed.status, StatusCode::OK, "{changed:?}");
    assert_eq!(changed.body["builder"]["limit"], 10);
    let sql = question_body(w.sales_folder, w.sales, "SELECT 1");
    assert_refused(&w, Method::PUT, &uri, sql.clone(), "sql_not_allowed").await;
    set_level(&w, false).await;
    let saved = w.builds(Method::PUT, &uri, Some(sql)).await;
    assert_eq!(saved.body["sql_query"], "SELECT 1");
}

#[tokio::test]
async fn structured_preview_and_cards_work_without_handwritten_sources() {
    let w = world().await;
    set_level(&w, true).await;
    let preview = preview_uri(w.sales);
    let sent = w
        .builds(Method::POST, &preview, Some(preview_body(question())))
        .await;
    assert_eq!(sent.body["code"], "source_not_configured");
    let body = new_card(w.on_sales, w.sales, question());
    let created = w.builds(Method::POST, WIDGETS, Some(body.clone())).await;
    assert_eq!(created.status, StatusCode::CREATED, "{created:?}");
    assert_eq!(
        w.stored(created.body["id"].as_i64().unwrap())
            .await
            .sql_query,
        QUESTION_SQL
    );
    let mut rows = body;
    rows["rows_sql"] = json!("SELECT 1");
    let mut stage = question();
    stage["source"] = with_computed("price * 2");
    for body in [
        sql_body(w.on_sales, w.sales, "SELECT 1", Value::Null),
        rows,
        new_card(w.on_sales, w.sales, stage.clone()),
    ] {
        assert_refused(&w, Method::POST, WIDGETS, body, "sql_not_allowed").await;
    }
    let mut filtered = preview_body(question());
    filtered["filters"] = json!([queried(w.sales, "SELECT 1")]);
    for body in [
        sql_preview("SELECT 1"),
        preview_body(with_computed("price * 2")),
        preview_body(stage),
        filtered,
    ] {
        assert_refused(&w, Method::POST, &preview, body, "sql_not_allowed").await;
    }
    let other = sql_body(w.on_sales, w.hr, "SELECT 1", Value::Null);
    let created = w.builds(Method::POST, WIDGETS, Some(other)).await;
    assert_eq!(created.status, StatusCode::CREATED, "{created:?}");
}

#[tokio::test]
async fn changing_a_title_preserves_the_hidden_query_and_rows_source() {
    let w = world().await;
    let held = w.question_card(w.on_sales, w.sales, question()).await;
    set_level(&w, true).await;
    let mut body = card_body(w.sales, Value::Null);
    body["title"] = json!("Renamed");
    let result = w
        .builds(Method::PUT, &widget_uri(held.id), Some(body))
        .await;
    assert_eq!(result.status, StatusCode::OK, "{result:?}");
    let saved = w.stored(held.id).await;
    assert_eq!(saved.title, "Renamed");
    assert_eq!(saved.builder, held.builder);
    assert_eq!(saved.rows_sql, held.rows_sql);
    assert_eq!(saved.sql_query, held.sql_query);
}
