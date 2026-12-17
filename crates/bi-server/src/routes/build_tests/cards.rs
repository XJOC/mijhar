//! What the server stores for a builder's card: its own SQL from their
//! question, and what is saved where they do not use the database.

use axum::http::{Method, StatusCode};
use bi_store::json_fields::Click;
use bi_store::models::ChartType;
use serde_json::{Value, json};

use super::*;

/// A key an answer must not carry for someone who does not use the card's
/// database.
fn assert_no_admin_fields(card: &Value) {
    for key in ["sql_query", "rows_sql", "alerts"] {
        assert!(card.get(key).is_none(), "{key} in {card}");
    }
}

#[tokio::test]
async fn a_new_card_runs_the_sql_the_server_writes() {
    let world = world().await;
    let body = new_card(world.on_sales, world.sales, question());
    let sent = world.builds(Method::POST, WIDGETS, Some(body)).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
    // They use the database, so they read what the server wrote.
    assert_eq!(
        (&sent.body["sql_query"], &sent.body["rows_sql"]),
        (&json!(QUESTION_SQL), &Value::Null)
    );
    assert!(sent.body.get("alerts").is_none());
    assert_eq!(sent.body["builder"], question());
    let stored = world.stored(sent.body["id"].as_i64().unwrap()).await;
    assert_eq!(stored.sql_query, QUESTION_SQL);
    assert_eq!(stored.rows_sql, None);
    assert_eq!(stored.project_id, Some(world.sales));
}

#[tokio::test]
async fn a_changed_question_is_written_again_and_the_rows_source_stays() {
    let world = world().await;
    let card = world
        .question_card(world.on_sales, world.sales, question())
        .await;
    let uri = widget_uri(card.id);

    // The same question keeps the SQL the admin edited.
    let mut renamed = card_body(world.sales, question());
    renamed["title"] = json!("New title");
    renamed["width"] = json!(4);
    renamed["rows_sql"] = json!("SELECT admin_rows");
    let sent = world.builds(Method::PUT, &uri, Some(renamed)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    assert_eq!(sent.body["sql_query"], json!("SELECT hand_written"));
    let stored = world.stored(card.id).await;
    assert_eq!(
        (
            stored.title.as_str(),
            stored.width,
            stored.sql_query.as_str()
        ),
        ("New title", 4, "SELECT hand_written")
    );
    assert_eq!(stored.rows_sql.as_deref(), Some("SELECT admin_rows"));

    let mut changed = question();
    changed["limit"] = json!(10);
    let mut body = card_body(world.sales, changed);
    body["rows_sql"] = json!("SELECT admin_rows");
    let sent = world.builds(Method::PUT, &uri, Some(body)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let stored = world.stored(card.id).await;
    assert_eq!(stored.sql_query, format!("{QUESTION_SQL}\nLIMIT 10"));
    assert_eq!(stored.rows_sql.as_deref(), Some("SELECT admin_rows"));
}

#[tokio::test]
async fn an_sql_card_takes_its_looks_and_nothing_else() {
    let world = world().await;
    let card = world.sql_card(world.on_sales).await;
    let uri = widget_uri(card.id);
    let mut looks = card_body(world.hr, Value::Null);
    looks["title"] = json!("Salaries");
    looks["chart_type"] = json!("bar");
    looks["height"] = json!(3);
    let sent = world.builds(Method::PUT, &uri, Some(looks.clone())).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    assert_no_admin_fields(&sent.body);
    assert_eq!(sent.body["builder"], Value::Null);
    let stored = world.stored(card.id).await;
    assert_eq!(
        (stored.title.as_str(), stored.chart_type, stored.height),
        ("Salaries", ChartType::Bar, 3)
    );
    assert_eq!(
        (stored.sql_query, stored.rows_sql, stored.project_id),
        (
            card.sql_query.clone(),
            card.rows_sql.clone(),
            Some(world.hr)
        )
    );

    // Not another database, whether or not they browse it.
    for database in [json!(world.sales), Value::Null] {
        let mut moved = looks.clone();
        moved["project_id"] = database;
        let sent = world.builds(Method::PUT, &uri, Some(moved)).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{sent:?}");
        assert_eq!(sent.body, json!({ "code": "forbidden" }));
    }
    // Nor a question in place of its query.
    let mut asked = looks.clone();
    asked["builder"] = question();
    let sent = world.builds(Method::PUT, &uri, Some(asked)).await;
    assert!(!sent.status.is_success(), "{sent:?}");
    assert_eq!(world.stored(card.id).await.sql_query, card.sql_query);

    let sent = world.builds(Method::DELETE, &uri, None).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
}

/// A click opens the card's rows source, and on a SQL card filters the board
/// by its query: on a database they do not use, whether it does stays as
/// saved.
#[tokio::test]
async fn the_click_on_sql_they_do_not_use_stays_as_saved() {
    let world = world().await;
    let sql = world.sql_card(world.on_sales).await;
    let asked = world
        .question_card(world.on_sales, world.hr, question())
        .await;
    let own = world.plain_card(world.on_sales, world.sales).await;
    let set = |id: i64, click: Option<Click>| {
        let world = &world;
        async move {
            let mut input = fixtures::input_of(world.stored(id).await);
            input.visual_config.click = click;
            widgets::update(&world.state.pool, id, &input)
                .await
                .unwrap();
        }
    };
    let sent_with = |database: i64, def: Value, click: &str| {
        let mut body = card_body(database, def);
        body["title"] = json!("Renamed");
        body["visual_config"]["click"] = json!(click);
        Some(body)
    };
    for (card, database, def) in [
        (sql.id, world.hr, Value::Null),
        (asked.id, world.hr, question()),
    ] {
        for (saved, sent) in [(Some(Click::Off), "auto"), (None, "off")] {
            set(card, saved).await;
            let body = sent_with(database, def.clone(), sent);
            let answer = world.builds(Method::PUT, &widget_uri(card), body).await;
            assert_eq!(answer.status, StatusCode::OK, "{answer:?}");
            let stored = world.stored(card).await;
            assert_eq!(
                (stored.title.as_str(), stored.visual_config.click),
                ("Renamed", saved)
            );
        }
        // The admin sends the card's SQL, and turns its click off.
        let saved = world.stored(card).await;
        let mut body = sent_with(database, def, "off");
        if let Some(body) = body.as_mut() {
            body["sql_query"] = json!(saved.sql_query);
            body["rows_sql"] = json!(saved.rows_sql);
        }
        let answer = world
            .send(&world.admin, Method::PUT, &widget_uri(card), body)
            .await;
        assert_eq!(answer.status, StatusCode::OK, "{answer:?}");
        let click = world.stored(card).await.visual_config.click;
        assert_eq!(click, Some(Click::Off));
    }
    // On a database they use, the click is theirs to set.
    let body = sent_with(world.sales, question(), "off");
    let answer = world.builds(Method::PUT, &widget_uri(own.id), body).await;
    assert_eq!(answer.status, StatusCode::OK, "{answer:?}");
    let click = world.stored(own.id).await.visual_config.click;
    assert_eq!(click, Some(Click::Off));
}

#[tokio::test]
async fn a_query_card_without_sql_or_a_question_is_invalid() {
    let world = world().await;
    let card = world
        .question_card(world.on_sales, world.sales, question())
        .await;
    for (method, uri, body) in [
        (
            Method::POST,
            WIDGETS.to_owned(),
            new_card(world.on_sales, world.sales, Value::Null),
        ),
        (
            Method::PUT,
            widget_uri(card.id),
            card_body(world.sales, Value::Null),
        ),
    ] {
        let sent = world.builds(method.clone(), &uri, Some(body)).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{method}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{method}");
    }
    assert_eq!(world.stored(card.id).await.sql_query, "SELECT hand_written");
}

#[tokio::test]
async fn a_question_the_server_cannot_write_is_invalid() {
    let world = world().await;
    let mut wrong = question();
    wrong["conditions"] = json!([{
        "column": { "table": "orders", "name": "total" }, "op": "gt", "values": ["1; DROP"]
    }]);
    let body = new_card(world.on_sales, world.sales, wrong.clone());
    let sent = world.builds(Method::POST, WIDGETS, Some(body)).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    let preview = preview_body(wrong);
    let sent = world
        .builds(Method::POST, &preview_uri(world.sales), Some(preview))
        .await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
}

/// MySQL refuses `ORDER BY` on a column the `GROUP BY` does not hold, so a
/// card that saved this would fail every time it ran.
#[tokio::test]
async fn a_summary_sorted_by_a_plain_column_is_not_saved() {
    let world = world().await;
    let created_at = json!({ "table": "orders", "name": "created_at" });
    let mut sorted = question();
    sorted["breakdowns"] = json!([{ "column": created_at, "bucket": "month", "as": "month" }]);
    sorted["sort"] = json!([{ "by": created_at, "dir": "asc" }]);
    // The admin's browser writes the SQL and sends it beside the question.
    for (cookie, sql) in [(&world.builder, ""), (&world.admin, "SELECT 1")] {
        let mut body = new_card(world.on_sales, world.sales, sorted.clone());
        body["sql_query"] = json!(sql);
        let sent = world.send(cookie, Method::POST, WIDGETS, Some(body)).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{sent:?}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    }
    let preview = preview_body(sorted);
    let sent = world
        .builds(Method::POST, &preview_uri(world.sales), Some(preview))
        .await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{sent:?}");
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));
}

#[tokio::test]
async fn text_and_heading_cards_are_made_changed_and_deleted() {
    let world = world().await;
    let mut body = text_body();
    body["dashboard_id"] = json!(world.on_sales);
    let sent = world.builds(Method::POST, WIDGETS, Some(body)).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
    let uri = widget_uri(sent.body["id"].as_i64().unwrap());
    let mut heading = text_body();
    heading["chart_type"] = json!("heading");
    heading["width"] = json!(24);
    heading["height"] = json!(1);
    let sent = world.builds(Method::PUT, &uri, Some(heading)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let sent = world.builds(Method::DELETE, &uri, None).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
}

async fn protect_hr(w: &World) {
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(w.hr)
        .execute(&w.state.pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn protected_old_and_new_sources_block_even_cosmetic_edits() {
    let w = world().await;
    let old = w.sql_card(w.on_sales).await;
    let clean = w.plain_card(w.on_shops, w.sales).await;
    protect_hr(&w).await;
    for (id, body) in [
        (old.id, card_body(w.hr, Value::Null)),
        (old.id, card_body(w.sales, question())),
        (clean.id, card_body(w.hr, question())),
    ] {
        questions::assert_refused_as(
            &w,
            &w.builder,
            (Method::PUT, widget_uri(id)),
            Some(body),
            "forbidden",
        )
        .await;
    }
    assert_eq!(w.stored(old.id).await.title, old.title);
    assert_eq!(w.stored(clean.id).await.project_id, Some(w.sales));
}

#[tokio::test]
async fn matching_filters_cannot_hide_the_second_source_of_a_question() {
    let w = world().await;
    let mut body = questions::question_body(w.sales_folder, w.sales, "SELECT {{city}}");
    body["filters"] = json!([filter("city")]);
    body["filters"][0]["values_query"] = json!({"project_id":w.hr,"sql":"SELECT 1"});
    let id = questions::made(&w, body).await;
    let existing = questions::placed(&w, w.on_shops, id).await;
    let board = board_body(w.sales_folder, json!([filter("city")]));
    let sent = w
        .builds(Method::PUT, &board_uri(w.on_sales), Some(board))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    protect_hr(&w).await;
    let resize = json!({"question_id":id,"position":1,"width":4,"height":2});
    for (method, uri, body) in [
        (
            Method::POST,
            WIDGETS.into(),
            questions::placing(w.on_sales, id),
        ),
        (Method::PUT, widget_uri(existing), resize),
    ] {
        let call = (method, uri);
        questions::assert_refused_as(&w, &w.builder, call, Some(body), "forbidden").await;
    }
    let cards = widgets::list(&w.state.pool, w.on_sales).await.unwrap();
    assert!(cards.is_empty());
    assert_eq!(w.stored(existing).await.width, 2);
}

#[tokio::test]
async fn dashboard_protection_precedes_card_locks_and_covers_unnamed_filters() {
    let w = world().await;
    w.queried_filter(w.on_sales).await;
    let own = w.plain_card(w.on_sales, w.sales).await;
    let save = (Method::POST, format!("{WIDGETS}/{}/question", own.id));
    let folder = json!({"folder_id":w.sales_folder});
    crate::test_support::locks::alert_on(&w.state.pool, own.id, w.admin_id).await;
    questions::assert_refused_as(
        &w,
        &w.builder,
        save.clone(),
        Some(folder.clone()),
        "edit_locked",
    )
    .await;
    protect_hr(&w).await;
    questions::assert_refused_as(&w, &w.builder, save, Some(folder), "forbidden").await;
    assert!(w.stored(own.id).await.question.is_none());
}
