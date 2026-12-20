use axum::http::{Method, StatusCode};
use serde_json::{Value, json};

use super::questions::{QUESTIONS, question_body, question_uri};
use super::sql::{assert_refused, queried, sql_body, sql_preview};
use super::*;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::routes::catalog::source::Output;
use crate::routes::questions::{deliver_model_fields, model_source, model_source_for};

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

async fn model_reader(w: &World) -> BrowserAccess {
    use axum::extract::FromRequestParts;

    let request =
        test_support::api_request(Method::GET, "/api/v1/questions", Some(&w.builder), None);
    BrowserAccess::from_request_parts(&mut request.into_parts().0, &w.state)
        .await
        .unwrap()
}

async fn model_id(w: &World) -> i64 {
    let mut body = question_body(w.sales_folder, w.sales, QUESTION_SQL);
    body["builder"] = question();
    questions::made(w, body).await
}

fn orders_catalog() -> bi_engine::explorer::Catalog {
    use bi_engine::explorer::{Catalog, Column, Table};

    Catalog {
        tables: vec![Table {
            name: "orders".into(),
            view: false,
            approx_rows: None,
            columns: vec![Column {
                name: "id".into(),
                data_type: "int".into(),
                nullable: false,
                primary_key: true,
            }],
            relations: vec![],
        }],
    }
}

#[test]
fn rejects_bound_variables_and_free_sql_at_any_depth() {
    let catalog = orders_catalog();
    let rejected = |value| {
        let def = serde_json::from_value(value).unwrap();
        assert!(model_source::columns(&def, &catalog).is_none());
    };
    for binding in [
        json!({"op":"filter","filter":"id"}),
        json!({"op":"filter_month","filter":"month"}),
        json!({"op":"filter_range","from":"start","to":"end"}),
    ] {
        let mut def = question();
        def["conditions"] = json!([binding]);
        def["conditions"][0]["column"] = json!({"table":"orders","name":"id"});
        rejected(def.clone());
        let mut outer = question();
        outer["source"] = def;
        rejected(outer);
    }
    let mut outer = question();
    outer["source"] = with_computed("id + 1");
    rejected(outer);
}

async fn eligible_fields(w: &World, reader: &BrowserAccess, id: i64) -> Vec<Output> {
    let (_, def) = model_source_for(&w.state, reader, id, w.sales, w.shops)
        .await
        .unwrap();
    model_source::columns(&def, &orders_catalog())
        .unwrap()
        .into_iter()
        .map(|field| Output {
            name: field.name,
            data_type: field.data_type,
            stamp: "internal".into(),
        })
        .collect()
}

#[tokio::test]
async fn losing_build_hides_the_same_model_source_but_keeps_the_question_readable() {
    let w = world().await;
    set_level(&w, true).await;
    let id = model_id(&w).await;
    let before = model_reader(&w).await;
    let outputs = eligible_fields(&w, &before, id).await;
    let send = async |fields| {
        deliver_model_fields(&w.state.pool, model_reader(&w).await, fields)
            .await
            .unwrap()
    };
    let pending = send(outputs.clone()).await;
    let answer = send(outputs).await;
    assert_eq!(answer.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(answer.into_body(), 1024)
        .await
        .unwrap();
    assert_eq!(
        serde_json::from_slice::<Value>(&bytes).unwrap(),
        json!({"columns":[{"name":"total","type":"decimal"}]})
    );

    let uri = format!("/api/v1/admin/roles/{}", w.builder_role);
    let role = json!({
        "name":"Builders",
        "folders":[{"folder_id":w.sales_folder,"can_build":false},
                   {"folder_id":w.shops,"can_build":true}],
        "databases":[{"project_id":w.sales,"builder_only":true}]
    });
    let changed = w.send(&w.admin, Method::PUT, &uri, Some(role)).await;
    assert_eq!(changed.status, StatusCode::OK, "{changed:?}");
    let late = axum::body::to_bytes(pending.into_body(), 1024).await;
    assert!(late.is_err());
    let after = model_reader(&w).await;
    for (reader, requested) in [(&before, id), (&after, id), (&after, -1)] {
        let result = model_source_for(&w.state, reader, requested, w.sales, w.shops).await;
        assert_unavailable(result.unwrap_err()).await;
    }
    for requested in [id, -1] {
        let uri = format!(
            "/api/v1/questions?model_source_id={requested}&project_id={}&folder_id={}",
            w.sales, w.shops
        );
        let denied = w.builds(Method::GET, &uri, None).await;
        assert_eq!(denied.status, StatusCode::NOT_FOUND);
        assert_eq!(denied.body, json!({"code":"not_found"}));
    }
    let uri = format!("/api/v1/questions/{id}");
    let read = w.builds(Method::GET, &uri, None).await;
    assert_eq!(read.status, StatusCode::OK);
    assert_eq!(read.body["can_build"], false);
    assert_eq!(read.body["title"], "Orders");
    assert!(read.body.get("builder").is_none());
    assert!(fixtures::query_logs(&w.state.pool).await.is_empty());
}

#[tokio::test]
async fn incomplete_model_request_never_falls_back_to_listing_questions() {
    let w = world().await;
    for params in ["model_source_id=1", "project_id=1&folder_id=2"] {
        let uri = format!("/api/v1/questions?{params}");
        let result = w.builds(Method::GET, &uri, None).await;
        assert_eq!(result.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(result.body, json!({"code":"invalid_input"}));
    }
}

#[tokio::test]
async fn restoring_a_database_grant_does_not_revive_an_old_eligibility_request() {
    let w = world().await;
    let id = model_id(&w).await;
    let before = model_reader(&w).await;
    let role = json!({
        "name":"Builders", "folders":[{"folder_id":w.sales_folder,"can_build":true}],
        "databases":[]
    });
    let uri = format!("/api/v1/admin/roles/{}", w.builder_role);
    let changed = w.send(&w.admin, Method::PUT, &uri, Some(role)).await;
    assert_eq!(changed.status, StatusCode::OK, "{changed:?}");
    let revoked = model_reader(&w).await;
    let result = model_source_for(&w.state, &revoked, id, w.sales, w.shops).await;
    assert_unavailable(result.unwrap_err()).await;
    set_level(&w, true).await;
    let stale = model_source_for(&w.state, &before, id, w.sales, w.shops).await;
    assert_unavailable(stale.unwrap_err()).await;
    let current = model_reader(&w).await;
    let fresh = model_source_for(&w.state, &current, id, w.sales, w.shops).await;
    assert!(fresh.is_ok());
}

async fn assert_unavailable(error: AppError) {
    use axum::response::IntoResponse;

    let response = error.into_response();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let bytes = axum::body::to_bytes(response.into_body(), 1024)
        .await
        .unwrap();
    let body: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(body, json!({"code":"not_found"}));
}

#[tokio::test]
async fn a_model_requires_a_saved_structured_source_and_both_build_grants() {
    let w = world().await;
    w.browses_hr().await;
    let mut body = question_body(w.sales_folder, w.sales, QUESTION_SQL);
    let manual = questions::made(&w, body.clone()).await;
    body["builder"] = question();
    let saved = questions::made(&w, body.clone()).await;
    body["sql_query"] = json!("SELECT 1");
    let edited = questions::made(&w, body.clone()).await;
    body["sql_query"] = json!(QUESTION_SQL);
    body["rows_sql"] = json!("SELECT 1");
    let rows = questions::made(&w, body).await;
    let input = new_card(w.on_sales, w.sales, question());
    let card = w.builds(Method::POST, WIDGETS, Some(input)).await;
    assert_eq!(card.status, StatusCode::CREATED);
    let own = sqlx::query_scalar("SELECT question_id FROM widgets WHERE id = ?")
        .bind(card.body["id"].as_i64().unwrap())
        .fetch_one(&w.state.pool)
        .await
        .unwrap();
    let reader = model_reader(&w).await;
    for (id, database, destination) in [
        (manual, w.sales, w.shops),
        (edited, w.sales, w.shops),
        (rows, w.sales, w.shops),
        (own, w.sales, w.shops),
        (saved, w.hr, w.shops),
        (saved, w.sales, w.people),
    ] {
        let result = model_source_for(&w.state, &reader, id, database, destination).await;
        assert_unavailable(result.unwrap_err()).await;
    }
    let card = questions::placed(&w, w.on_shops, saved).await;
    test_support::locks::alert_on(&w.state.pool, card, w.admin_id).await;
    let reader = model_reader(&w).await;
    let result = model_source_for(&w.state, &reader, saved, w.sales, w.shops).await;
    assert_unavailable(result.unwrap_err()).await;
}

#[tokio::test]
async fn a_model_cannot_use_a_selected_grant_even_if_the_column_is_listed() {
    let w = world().await;
    let id = model_id(&w).await;
    set_level(&w, true).await;
    field_access::protect(&w, w.sales).await;
    let tables = json!([{"name":"orders","columns":[{"name":"id","column_type":"int"}]}]);
    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, 'selected', ?)")
        .bind(w.builder_role)
        .bind(w.sales)
        .bind(tables.to_string())
        .execute(&w.state.pool)
        .await
        .unwrap();
    let reader = model_reader(&w).await;
    let denied = model_source_for(&w.state, &reader, id, w.sales, w.shops).await;
    assert_unavailable(denied.unwrap_err()).await;
}

#[tokio::test]
async fn a_source_trashed_during_the_schema_read_is_no_longer_eligible() {
    let w = world().await;
    let id = model_id(&w).await;
    let reader = model_reader(&w).await;
    let (_, def) = model_source_for(&w.state, &reader, id, w.sales, w.shops)
        .await
        .unwrap();
    bi_store::repos::trash::trash_question(&w.state.pool, id)
        .await
        .unwrap();
    assert!(model_source::columns(&def, &orders_catalog()).is_some());
    let result = model_source_for(&w.state, &reader, id, w.sales, w.shops).await;
    assert_unavailable(result.unwrap_err()).await;
}
