use super::*;

async fn suspend(w: &World, project: i64) {
    sqlx::query(
        "INSERT INTO field_sources (project_id, source_revision, suspended) VALUES (?, 1, 1)",
    )
    .bind(project)
    .execute(&w.state.pool)
    .await
    .unwrap();
}

#[tokio::test]
async fn admin_cannot_create_on_suspended_source() {
    let w = world().await;
    let body = question_body(w.sales_folder, w.sales, "SELECT 1");
    made(&w, body.clone()).await;
    suspend(&w, w.sales).await;
    denied(&w, Method::POST, QUESTIONS.into(), body).await;
}

async fn counts(w: &World) -> (i64, i64) {
    sqlx::query_as("SELECT (SELECT count(*) FROM questions_all), (SELECT count(*) FROM widgets)")
        .fetch_one(&w.state.pool)
        .await
        .unwrap()
}

async fn denied(w: &World, method: Method, uri: String, body: Value) {
    let pool = &w.state.pool;
    let before = counts(w).await;
    let board = dashboards::get(pool, w.on_sales).await.unwrap();
    let cards = widgets::list_with_builder(pool, w.on_sales).await.unwrap();
    assert_refused_as(w, &w.admin, (method, uri), Some(body), "forbidden").await;
    assert_eq!(counts(w).await, before);
    assert_eq!(dashboards::get(pool, w.on_sales).await.unwrap(), board);
    assert_eq!(
        widgets::list_with_builder(pool, w.on_sales).await.unwrap(),
        cards
    );
}

#[tokio::test]
async fn admin_cannot_change_to_or_from_suspended_sources() {
    let w = world().await;
    let pool = &w.state.pool;
    let mut create = new_card(w.on_sales, w.hr, Value::Null);
    create["sql_query"] = json!("SELECT 1");
    let sent = w
        .send(&w.admin, Method::POST, WIDGETS, Some(create.clone()))
        .await;
    assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
    let mut items = Vec::with_capacity(2);
    for (old, new) in [(w.sales, w.hr), (w.hr, w.sales)] {
        let id = made(&w, question_body(w.sales_folder, old, "SELECT 1")).await;
        let card = w.plain_card(w.on_sales, old).await.id;
        items.push((id, card, old, new));
    }
    suspend(&w, w.hr).await;
    denied(&w, Method::POST, WIDGETS.into(), create).await;
    for (id, card, old, new) in items {
        denied(
            &w,
            Method::PUT,
            question_uri(id),
            question_body(w.sales_folder, new, "SELECT 2"),
        )
        .await;
        assert_eq!(questions::get(pool, id).await.unwrap().project_id, old);
        let mut update = card_body(new, Value::Null);
        update["sql_query"] = json!("SELECT 2");
        denied(&w, Method::PUT, format!("{WIDGETS}/{card}"), update).await;
        assert_eq!(
            widgets::get(pool, card).await.unwrap().widget.project_id,
            Some(old)
        );
        if old == w.hr {
            denied(&w, Method::POST, WIDGETS.into(), placing(w.on_sales, id)).await;
            refuse_save(&w, card).await;
        }
    }
}

async fn refuse_save(w: &World, card: i64) {
    denied(
        w,
        Method::POST,
        format!("{WIDGETS}/{card}/question"),
        json!({"folder_id":w.sales_folder}),
    )
    .await;
    assert!(
        widgets::get(&w.state.pool, card)
            .await
            .unwrap()
            .widget
            .question
            .is_none()
    );
}

#[tokio::test]
async fn admin_checks_old_and_new_values_sources_even_when_filter_already_exists() {
    let w = world().await;
    let pool = &w.state.pool;
    let plain = question_body(w.sales_folder, w.sales, "SELECT 1");
    let mut queried = question_body(w.sales_folder, w.sales, "SELECT {{city}}");
    queried["filters"] = json!([filter("city")]);
    queried["filters"][0]["values_query"] = json!({"project_id":w.hr,"sql":"SELECT 1"});
    let first = made(&w, plain.clone()).await;
    let second = made(&w, queried.clone()).await;
    w.queried_filter(w.on_sales).await;
    let named = fixtures::sql_widget(pool, w.on_sales, w.sales, "SELECT {{city}}")
        .await
        .id;
    suspend(&w, w.hr).await;
    denied(&w, Method::POST, QUESTIONS.into(), queried.clone()).await;
    denied(&w, Method::PUT, question_uri(first), queried).await;
    assert!(
        questions::get(pool, first)
            .await
            .unwrap()
            .filters
            .is_empty()
    );
    denied(&w, Method::PUT, question_uri(second), plain).await;
    assert_eq!(questions::get(pool, second).await.unwrap().filters.len(), 1);
    denied(
        &w,
        Method::POST,
        WIDGETS.into(),
        placing(w.on_sales, second),
    )
    .await;
    denied(
        &w,
        Method::POST,
        WIDGETS.into(),
        placing(w.on_shops, second),
    )
    .await;
    assert!(
        dashboards::get(pool, w.on_shops)
            .await
            .unwrap()
            .filters
            .is_empty()
    );
    refuse_save(&w, named).await;
    denied(&w, Method::POST, WIDGETS.into(), placing(w.on_sales, first)).await;
    let placed_id = placed(&w, w.on_shops, first).await;
    let card = w.stored(placed_id).await;
    assert_eq!(card.dashboard_id, w.on_shops);
    assert_eq!(card.question.unwrap().id, first);
}

#[tokio::test]
async fn unrelated_suspended_filter_does_not_block_legacy_card_saves() {
    let w = world().await;
    w.queried_filter(w.on_sales).await;
    let blocked = w.plain_card(w.on_sales, w.sales).await.id;
    let card = w.plain_card(w.on_shops, w.sales).await.id;
    suspend(&w, w.hr).await;
    let mut body = card_body(w.sales, Value::Null);
    body["sql_query"] = json!("SELECT 2");
    denied(&w, Method::PUT, widget_uri(blocked), body.clone()).await;
    refuse_save(&w, blocked).await;

    let uri = widget_uri(card);
    let changed = w.send(&w.admin, Method::PUT, &uri, Some(body)).await;
    assert_eq!(changed.status, StatusCode::OK, "{changed:?}");
    assert_eq!(w.stored(card).await.sql_query, "SELECT 2");
    let folder = json!({ "folder_id": w.sales_folder });
    let saved = w
        .send(
            &w.admin,
            Method::POST,
            &format!("{uri}/question"),
            Some(folder),
        )
        .await;
    assert_eq!(saved.status, StatusCode::OK, "{saved:?}");
    let stored = w.stored(card).await;
    assert_eq!(stored.dashboard_id, w.on_shops);
    let question = questions::get(&w.state.pool, stored.question.unwrap().id)
        .await
        .unwrap();
    assert_eq!(question.folder_id, w.sales_folder);
    assert_eq!(question.sql_query, "SELECT 2");
    assert!(question.filters.is_empty());
}
