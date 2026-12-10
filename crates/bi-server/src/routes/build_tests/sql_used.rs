//! What someone who is not an admin writes on a database they use: the same as
//! an admin, but for the SQL of a question, which the server writes.

use axum::http::{Method, StatusCode};
use bi_store::repos::dashboards;
use serde_json::{Value, json};

use super::sql::{assert_refused, queried, sql_body, sql_preview, view};
use super::*;

#[tokio::test]
async fn a_builder_writes_cards_and_rows_sources_on_a_database_they_use() {
    let world = world().await;
    let (on, sales) = (world.on_sales, world.sales);

    // A SQL card with a rows source, stored as written and answered with it.
    let body = sql_body(on, sales, "SELECT * FROM orders", json!("SELECT 2"));
    let sent = world.builds(Method::POST, WIDGETS, Some(body)).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
    assert_eq!(
        (&sent.body["sql_query"], &sent.body["rows_sql"]),
        (&json!("SELECT * FROM orders"), &json!("SELECT 2"))
    );
    let card = sent.body["id"].as_i64().unwrap();
    let mut changed = card_body(sales, Value::Null);
    changed["sql_query"] = json!("SELECT id FROM orders");
    let sent = world
        .builds(Method::PUT, &widget_uri(card), Some(changed))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let stored = world.stored(card).await;
    // A rows source sent as null is removed.
    assert_eq!(
        (stored.sql_query.as_str(), stored.rows_sql),
        ("SELECT id FROM orders", None)
    );

    // A question with a computed column: the server writes the SQL.
    let mut body = new_card(on, sales, with_computed("price * 2"));
    body["rows_sql"] = json!("SELECT 3");
    let sent = world.builds(Method::POST, WIDGETS, Some(body)).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
    let asked = sent.body["id"].as_i64().unwrap();
    let stored = world.stored(asked).await;
    assert!(
        stored.sql_query.contains("price * 2"),
        "{}",
        stored.sql_query
    );
    assert_eq!(stored.rows_sql.as_deref(), Some("SELECT 3"));
    // And a change of the question writes it again.
    let mut body = card_body(sales, question());
    body["rows_sql"] = json!("SELECT 3");
    let sent = world
        .builds(Method::PUT, &widget_uri(asked), Some(body))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    assert_eq!(world.stored(asked).await.sql_query, QUESTION_SQL);
}

#[tokio::test]
async fn a_builder_previews_and_lists_values_on_a_database_they_use() {
    let world = world().await;
    let (on, sales) = (world.on_sales, world.sales);
    let pool = &world.state.pool;
    fixtures::sql_widget(pool, on, sales, "SELECT id FROM orders").await;
    // A preview of SQL and of a question with an expression.
    for body in [
        sql_preview("SELECT 1"),
        preview_body(with_computed("price * 2")),
    ] {
        let sent = world
            .builds(Method::POST, &preview_uri(sales), Some(body))
            .await;
        // Past every check, it fails only on the database's unset URL.
        assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
    }

    // A values query: written, read back, and removed by leaving it out.
    let body = board_body(
        world.sales_folder,
        json!([queried(sales, "SELECT name FROM cities")]),
    );
    let sent = world.builds(Method::PUT, &board_uri(on), Some(body)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let shown = json!({ "project_id": sales, "sql": "SELECT name FROM cities" });
    assert_eq!(sent.body["filters"][0]["values_query"], shown);
    let seen = view(&world, &world.builder, on).await;
    assert_eq!(seen["filters"][0]["values_query"], shown);
    assert_eq!(
        seen["widgets"][0]["sql_query"],
        json!("SELECT id FROM orders")
    );
    let body = board_body(world.sales_folder, json!([filter("city")]));
    let sent = world.builds(Method::PUT, &board_uri(on), Some(body)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let board = dashboards::get(&world.state.pool, on).await.unwrap();
    assert_eq!(board.filters[0].values_query, None);
}

/// Using one database writes nothing on another, and moves nothing from it.
#[tokio::test]
async fn sql_stays_on_its_database_unless_both_are_used() {
    let world = world().await;
    let (on, sales, hr) = (world.on_sales, world.sales, world.hr);
    let theirs = world.sql_card(on).await;
    let body = sql_body(on, sales, "SELECT 1", Value::Null);
    let sent = world.builds(Method::POST, WIDGETS, Some(body)).await;
    let own = sent.body["id"].as_i64().unwrap();
    let before = world.written(on).await;

    let moved = |database: i64, sql: &str| {
        let mut body = card_body(database, Value::Null);
        body["sql_query"] = json!(sql);
        body
    };
    let mut text = text_body();
    text["body"] = json!("gone");
    for (card, body) in [
        // The other database's SQL to theirs, as sent or as saved.
        (theirs.id, moved(sales, "SELECT 1")),
        (theirs.id, moved(sales, "")),
        // Theirs to the other database.
        (own, moved(hr, "SELECT 1")),
        (theirs.id, text.clone()),
    ] {
        let uri = widget_uri(card);
        assert_refused(&world, Method::PUT, &uri, body, "forbidden").await;
    }
    assert_eq!(world.written(on).await, before);
    // Their own card they may write, and it still does not become a text card.
    let sent = world
        .builds(Method::PUT, &widget_uri(own), Some(text))
        .await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{sent:?}");
    assert_eq!(world.written(on).await, before);

    // With both, the admin's card moves, with the SQL they send.
    world.browses_hr().await;
    let body = moved(sales, "SELECT 5");
    let sent = world
        .builds(Method::PUT, &widget_uri(theirs.id), Some(body))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let stored = world.stored(theirs.id).await;
    assert_eq!(
        (
            stored.project_id,
            stored.sql_query.as_str(),
            stored.rows_sql
        ),
        (Some(sales), "SELECT 5", None)
    );
}
