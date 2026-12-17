use super::*;
use questions::{assert_refused_as, placing, question_uri};

const SQL: &str = "SELECT phone FROM sales_orders";

async fn created(w: &World, body: Value) -> i64 {
    let sent = w.builds(Method::POST, QUESTIONS, Some(body)).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
    sent.body["id"].as_i64().unwrap()
}

async fn denied_reads(w: &World, id: i64) {
    let uri = format!("/api/v1/questions/{id}");
    for (method, path, body) in [
        (Method::GET, uri.clone(), None),
        (Method::GET, format!("{uri}/filters/city/values"), None),
        (
            Method::POST,
            format!("{uri}/run"),
            Some(json!({"filters":{}})),
        ),
    ] {
        assert_refused_as(w, &w.builder, (method, path), body, "forbidden").await;
    }
}

#[tokio::test]
async fn selected_cannot_reuse_saved_sql_or_change_its_audience() {
    let w = world().await;
    w.browses_hr().await;
    let pool = &w.state.pool;
    let role = roles::role(pool, "Shop readers", &[(w.shops, false)], &[]).await;
    let (_, reader) = roles::holder(pool, "shops@example.test", role).await;
    let mut body = question_body(w.sales_folder, w.sales, SQL);
    body["filters"] = json!([sql::queried(w.sales, "SELECT city FROM sales_orders")]);
    let id = created(&w, body.clone()).await;
    let before = bi_store::repos::questions::get(pool, id).await.unwrap();
    let card = fixtures::sql_widget(pool, w.on_sales, w.sales, SQL).await;
    let counts = content_counts(&w).await;
    let target = sql::view(&w, &reader, w.on_shops).await;
    select_amount(&w).await;
    denied_reads(&w, id).await;
    let mut looks = body.clone();
    looks["sql_query"] = json!("");
    looks["title"] = json!("Renamed");
    let outside = question_body(w.sales_folder, w.hr, "SELECT 1");
    for (method, uri, payload) in [
        (Method::POST, preview_uri(w.sales), sql::sql_preview(SQL)),
        (Method::POST, QUESTIONS.to_owned(), body.clone()),
        (Method::PUT, question_uri(id), looks),
        (Method::PUT, question_uri(id), outside.clone()),
        (Method::POST, WIDGETS.to_owned(), placing(w.on_shops, id)),
        (
            Method::POST,
            format!("{WIDGETS}/{}/question", card.id),
            json!({"folder_id":w.shops}),
        ),
    ] {
        assert_refused_as(&w, &w.builder, (method, uri), Some(payload), "forbidden").await;
    }
    assert_eq!(content_counts(&w).await, counts);
    assert_eq!(sql::view(&w, &reader, w.on_shops).await, target);
    assert_eq!(w.stored(card.id).await, card);
    assert_eq!(
        bi_store::repos::questions::get(pool, id).await.unwrap(),
        before
    );
    let independent = created(&w, outside).await;
    sql::assert_refused(
        &w,
        Method::PUT,
        &question_uri(independent),
        body,
        "forbidden",
    )
    .await;
    let saved = bi_store::repos::questions::get(pool, independent)
        .await
        .unwrap();
    assert_eq!(saved.project_id, w.hr);
    assert_eq!(saved.sql_query, "SELECT 1");
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn selected_cannot_open_or_copy_a_saved_builder_definition() {
    let w = world().await;
    let mut body = question_body(w.shops, w.sales, "");
    body["builder"] = with_computed("cost * 2");
    body["builder"]["table"] = json!("sales_orders");
    let id = created(&w, body.clone()).await;
    let uri = format!("/api/v1/questions/{id}");
    let opened = w.builds(Method::GET, &uri, None).await;
    assert_eq!(opened.body["builder"], body["builder"]);
    assert!(opened.body["sql_query"].is_string());
    select_amount(&w).await;
    assert_refused_as(&w, &w.builder, (Method::GET, uri), None, "forbidden").await;
    body["folder_id"] = json!(w.sales_folder);
    sql::assert_refused(&w, Method::POST, QUESTIONS, body, "forbidden").await;
    assert_eq!(content_counts(&w).await, (1, 0));
    assert!(fixtures::query_logs(&w.state.pool).await.is_empty());
}
