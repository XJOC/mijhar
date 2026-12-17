use super::*;

fn sum() -> Value {
    let mut def = question();
    def["table"] = json!("sales_orders");
    def["measures"] = json!([{
        "fn":"sum", "column":{"table":"sales_orders","name":"amount"}, "as":"total"
    }]);
    def
}

fn structured_cases() -> [Value; 4] {
    let mut filtered = sum();
    filtered["conditions"] = json!([{
        "column":{"table":"sales_orders","name":"cost"}, "op":"gt", "values":["25"]
    }]);
    let mut joined = sum();
    joined["joins"] = json!([{
        "kind":"left", "from":"sales_orders", "column":"phone",
        "table":"payroll", "ref_column":"secret"
    }]);
    let mut alias = sum();
    alias["measures"][0]["column"]["name"] = json!("cost");
    alias["measures"][0]["as"] = json!("amount");
    let mut wildcard = sum();
    wildcard["measures"] = json!([]);
    [filtered, joined, alias, wildcard]
}

fn expression_cases() -> [Value; 2] {
    let mut expression = with_computed("cost * 2");
    expression["table"] = json!("sales_orders");
    let mut middle = question();
    middle["table"] = json!("computed_rows");
    middle["measures"] = json!([]);
    middle["columns"] = json!([{"table":"computed_rows","name":"double"}]);
    middle["source"] = expression.clone();
    let mut nested = question();
    nested["table"] = json!("derived_rows");
    nested["source"] = middle;
    [expression, nested]
}

fn save(w: &World, def: Value) -> Value {
    let mut body = question_body(w.sales_folder, w.sales, "");
    body["builder"] = def;
    body
}

async fn reject_pair(w: &World, preview: Value, body: Value) {
    sql::assert_refused(w, Method::POST, &preview_uri(w.sales), preview, "forbidden").await;
    sql::assert_refused(w, Method::POST, QUESTIONS, body, "forbidden").await;
}

#[tokio::test]
async fn selected_rejects_each_valid_definition_before_preview_or_save() {
    let w = world().await;
    select_amount(&w).await;
    for def in std::iter::once(sum())
        .chain(structured_cases())
        .chain(expression_cases())
    {
        reject_pair(&w, preview_body(def.clone()), save(&w, def)).await;
    }
    let mut preview = preview_body(sum());
    preview["sql"] = json!("SELECT cost FROM sales_orders");
    let mut body = save(&w, sum());
    body["sql_query"] = preview["sql"].clone();
    reject_pair(&w, preview.clone(), body.clone()).await;
    assert_eq!(content_counts(&w).await, (0, 0));
    assert!(fixtures::query_logs(&w.state.pool).await.is_empty());

    check_all_grant(&w).await;
    // A conflicting SQL string is invalid even with full SQL rights.
    sql::assert_refused(&w, Method::POST, QUESTIONS, body, "sql_not_allowed").await;
    let sent = w
        .builds(Method::POST, &preview_uri(w.sales), Some(preview))
        .await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(content_counts(&w).await, (7, 0));
}

async fn check_all_grant(w: &World) {
    allow_all(w).await;
    let saved = w
        .builds(Method::POST, QUESTIONS, Some(save(w, sum())))
        .await;
    assert_eq!(saved.status, StatusCode::CREATED, "{saved:?}");
    assert!(saved.body.get("sql_query").is_none());
    let id = saved.body["id"].as_i64().unwrap();
    let stored = bi_store::repos::questions::get(&w.state.pool, id)
        .await
        .unwrap();
    assert_eq!(
        stored.sql_query,
        "SELECT SUM(`sales_orders`.`amount`) AS `total`\nFROM `sales_orders`"
    );
    for def in expression_cases() {
        sql::assert_refused(w, Method::POST, QUESTIONS, save(w, def), "sql_not_allowed").await;
    }
    set_level(w, false).await;
    for def in structured_cases().into_iter().chain(expression_cases()) {
        let sent = w
            .builds(Method::POST, QUESTIONS, Some(save(w, def.clone())))
            .await;
        assert_eq!(sent.status, StatusCode::CREATED, "{def} {sent:?}");
        assert_eq!(sent.body["builder"], def);
    }
}

#[cfg(feature = "live-db")]
#[tokio::test]
async fn only_all_with_build_can_preview_the_sum_of_the_selected_column() {
    let mut w = world().await;
    let pool = &w.state.pool;
    w.sales = fixtures::live_project(pool, 100).await.id;
    sqlx::query("UPDATE projects SET db_name = 'projection_race' WHERE id = ?")
        .bind(w.sales)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO role_projects(role_id, project_id, builder_only) VALUES (?, ?, 1)")
        .bind(w.builder_role)
        .bind(w.sales)
        .execute(pool)
        .await
        .unwrap();
    select_amount(&w).await;
    let uri = preview_uri(w.sales);
    let preview = preview_body(sum());
    sql::assert_refused(&w, Method::POST, &uri, preview.clone(), "forbidden").await;
    assert!(fixtures::query_logs(pool).await.is_empty());
    allow_all(&w).await;
    let sent = w.builds(Method::POST, &uri, Some(preview)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    assert_eq!(sent.body["columns"], json!(["total"]));
    assert_eq!(sent.body["rows"], json!([["220"]]));
    assert_eq!(fixtures::query_logs(pool).await.len(), 1);
}
