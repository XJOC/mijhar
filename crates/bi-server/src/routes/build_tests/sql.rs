//! SQL by someone who is not an admin (rule 16 of section 7): none on a
//! database they do not use, and on one they use the same as an admin's, but
//! for the SQL of a question, which the server writes.

use axum::http::{Method, StatusCode};
use bi_store::repos::dashboards;
use serde_json::{Value, json};

use super::*;
use crate::test_support::roles;

async fn assert_refused(world: &World, method: Method, uri: &str, body: Value, code: &str) {
    let sent = world.builds(method.clone(), uri, Some(body.clone())).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN, "{method} {uri} {body}");
    assert_eq!(sent.body, json!({ "code": code }), "{method} {uri} {body}");
}

/// The body of a new card written as SQL.
fn sql_body(dashboard: i64, database: i64, sql: &str, rows: Value) -> Value {
    let mut body = new_card(dashboard, database, Value::Null);
    body["sql_query"] = json!(sql);
    body["rows_sql"] = rows;
    body
}

fn sql_preview(sql: &str) -> Value {
    json!({ "sql": sql, "filters": [], "values": {} })
}

fn queried(database: i64, sql: &str) -> Value {
    let mut city = filter("city");
    city["values_query"] = json!({ "project_id": database, "sql": sql });
    city
}

/// Every answer about `dashboard` as `cookie` reads it.
async fn view(world: &World, cookie: &str, dashboard: i64) -> Value {
    let uri = format!("/api/v1/dashboards/{dashboard}");
    let sent = world.send(cookie, Method::GET, &uri, None).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    sent.body
}

/// "Sales" holding the admin's SQL on `hr`: a SQL card with a rows source, a
/// question, and a filter's values query. Returns the world and the two cards.
async fn theirs() -> (World, i64, i64) {
    let world = world().await;
    let sql = world.sql_card(world.on_sales).await.id;
    let asked = world.plain_card(world.on_sales, world.hr).await.id;
    world.queried_filter(world.on_sales).await;
    (world, sql, asked)
}

#[tokio::test]
async fn a_builder_writes_no_card_on_a_database_they_do_not_use() {
    let (world, sql, asked) = theirs().await;
    let (on, hr) = (world.on_sales, world.hr);
    let before = world.written(on).await;

    // A new card on it, of any kind.
    for body in [
        sql_body(on, hr, "SELECT 1", Value::Null),
        sql_body(on, hr, "SELECT 1", json!("SELECT 2")),
        new_card(on, hr, question()),
        new_card(on, hr, with_computed("price * 2")),
    ] {
        assert_refused(&world, Method::POST, WIDGETS, body, "forbidden").await;
    }
    // SQL on a saved card, written again exactly as it is too.
    for (card, def) in [(sql, Value::Null), (asked, question())] {
        for (field, value) in [
            ("sql_query", "SELECT evil"),
            ("sql_query", " "),
            ("sql_query", "SELECT secret FROM salaries"),
            ("rows_sql", "SELECT evil"),
            ("rows_sql", ""),
        ] {
            let mut body = card_body(hr, def.clone());
            body[field] = json!(value);
            let uri = widget_uri(card);
            assert_refused(&world, Method::PUT, &uri, body, "sql_not_allowed").await;
        }
    }
    // A new computed column, or any other change of the question.
    let mut other_table = question();
    other_table["table"] = json!("salaries");
    for def in [with_computed("price * 2"), other_table] {
        let uri = widget_uri(asked);
        assert_refused(&world, Method::PUT, &uri, card_body(hr, def), "forbidden").await;
    }
    assert_eq!(world.written(on).await, before);
}

#[tokio::test]
async fn a_builder_neither_previews_lists_nor_reads_sql_of_a_database_they_do_not_use() {
    let (world, _, _) = theirs().await;
    let (on, hr) = (world.on_sales, world.hr);
    let before = world.written(on).await;
    // A preview of it.
    for body in [
        sql_preview("SELECT 1"),
        preview_body(question()),
        preview_body(with_computed("price * 2")),
    ] {
        assert_refused(&world, Method::POST, &preview_uri(hr), body, "forbidden").await;
    }
    // A values query on it, on this dashboard or a new one.
    for text in ["SELECT evil", "SELECT names FROM salaries", ""] {
        let body = board_body(world.sales_folder, json!([queried(hr, text)]));
        let uri = board_uri(on);
        assert_refused(&world, Method::PUT, &uri, body.clone(), "sql_not_allowed").await;
        assert_refused(&world, Method::POST, BOARDS, body, "sql_not_allowed").await;
    }
    assert_eq!(world.written(on).await, before);
    assert!(fixtures::query_logs(&world.state.pool).await.is_empty());

    // Nor do they read its SQL.
    let seen = view(&world, &world.builder, on).await;
    let text = seen.to_string();
    assert!(
        !text.contains("salaries") && !text.contains("hand_written"),
        "{text}"
    );
    for card in seen["widgets"].as_array().unwrap() {
        assert!(card.get("sql_query").is_none(), "{card}");
        assert!(card.get("rows_sql").is_none(), "{card}");
    }
    assert_eq!(
        seen["filters"][0]["values_query"],
        json!({ "project_id": hr })
    );
}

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
    // Their own card may become a text card: they use its database.
    let sent = world
        .builds(Method::PUT, &widget_uri(own), Some(text))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");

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

/// A builder card never carries SQL of its own beside its definition.
#[tokio::test]
async fn a_question_carries_no_sql_of_the_builders() {
    let world = world().await;
    let (on, sales) = (world.on_sales, world.sales);
    let card = world.question_card(on, sales, question()).await;
    let before = world.written(on).await;
    for sql in ["SELECT evil", "SELECT hand_written", " "] {
        let mut new = new_card(on, sales, question());
        new["sql_query"] = json!(sql);
        assert_refused(&world, Method::POST, WIDGETS, new, "sql_not_allowed").await;
        let mut body = card_body(sales, question());
        body["sql_query"] = json!(sql);
        let uri = widget_uri(card.id);
        assert_refused(&world, Method::PUT, &uri, body, "sql_not_allowed").await;
    }
    assert_eq!(world.written(on).await, before);
}

#[tokio::test]
async fn a_text_card_takes_no_sql() {
    let world = world().await;
    let card = world.text_card(world.on_sales).await;
    let before = world.written(world.on_sales).await;
    for field in ["sql_query", "rows_sql"] {
        let mut body = text_body();
        body[field] = json!("SELECT evil");
        let uri = widget_uri(card.id);
        assert_refused(&world, Method::PUT, &uri, body.clone(), "sql_not_allowed").await;
        body["dashboard_id"] = json!(world.on_sales);
        assert_refused(&world, Method::POST, WIDGETS, body, "sql_not_allowed").await;
    }
    assert_eq!(world.written(world.on_sales).await, before);
}

/// A query card names its database before any SQL of it is anyone's.
#[tokio::test]
async fn a_query_card_without_a_database_takes_no_sql() {
    let world = world().await;
    let mut body = sql_body(world.on_sales, world.sales, "SELECT 1", Value::Null);
    body["project_id"] = Value::Null;
    assert_refused(
        &world,
        Method::POST,
        WIDGETS,
        body.clone(),
        "sql_not_allowed",
    )
    .await;
    body["sql_query"] = json!("");
    let sent = world.builds(Method::POST, WIDGETS, Some(body)).await;
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));
}

/// A grant on a database that is off uses nothing until it is on again.
#[tokio::test]
async fn a_database_that_is_off_is_not_used() {
    let world = world().await;
    let off = fixtures::project(&world.state.pool, "old", false).await.id;
    let grants = [(world.sales_folder, true)];
    let role = roles::role(&world.state.pool, "Archivists", &grants, &[off]).await;
    let (_, cookie) = roles::holder(&world.state.pool, "o@x.com", role).await;
    let pool = &world.state.pool;
    let card = fixtures::sql_widget(pool, world.on_sales, off, "SELECT old_secret").await;
    let before = world.written(world.on_sales).await;

    let seen = view(&world, &cookie, world.on_sales).await;
    assert!(seen["widgets"][0].get("sql_query").is_none(), "{seen}");
    let mut body = card_body(off, Value::Null);
    body["sql_query"] = json!("SELECT evil");
    let city = board_body(world.sales_folder, json!([queried(off, "SELECT 1")]));
    for (method, uri, body, code) in [
        (Method::PUT, widget_uri(card.id), body, "sql_not_allowed"),
        (
            Method::PUT,
            board_uri(world.on_sales),
            city,
            "sql_not_allowed",
        ),
        (
            Method::POST,
            preview_uri(off),
            sql_preview("SELECT 1"),
            "forbidden",
        ),
    ] {
        let sent = world.send(&cookie, method, &uri, Some(body)).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{uri}");
        assert_eq!(sent.body, json!({ "code": code }), "{uri}");
    }
    assert_eq!(world.written(world.on_sales).await, before);
}

/// Using a database without building anywhere writes nothing: it browses.
#[tokio::test]
async fn using_a_database_without_building_only_browses_it() {
    let world = world().await;
    let sales = world.sales;
    let grants = [(world.root, false)];
    let role = roles::role(&world.state.pool, "Analysts", &grants, &[sales]).await;
    let (_, cookie) = roles::holder(&world.state.pool, "n@x.com", role).await;
    let uri = format!("/api/v1/projects/{sales}/labels");
    let sent = world.send(&cookie, Method::GET, &uri, None).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let card = world.plain_card(world.on_sales, sales).await;
    for (method, uri, body) in [
        (
            Method::POST,
            preview_uri(sales),
            Some(sql_preview("SELECT 1")),
        ),
        (
            Method::POST,
            preview_uri(sales),
            Some(preview_body(question())),
        ),
        (
            Method::POST,
            WIDGETS.to_owned(),
            Some(sql_body(world.on_sales, sales, "SELECT 1", Value::Null)),
        ),
        (Method::PUT, widget_uri(card.id), None),
        (Method::DELETE, widget_uri(card.id), None),
        (
            Method::PUT,
            board_uri(world.on_sales),
            Some(board_body(world.sales_folder, json!([]))),
        ),
    ] {
        let sent = world.send(&cookie, method.clone(), &uri, body).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{method} {uri}");
        assert_eq!(sent.body, json!({ "code": "forbidden" }), "{method} {uri}");
    }
    let seen = view(&world, &cookie, world.on_sales).await;
    assert!(seen["widgets"][0].get("sql_query").is_none(), "{seen}");
}
