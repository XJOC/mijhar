//! SQL by someone who is not an admin (rule 16 of section 7), refused: none on
//! a database they do not use, and none of their own beside a question. What
//! they write on one they use is in `sql_used`.

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};

use super::*;
use crate::test_support::roles;

pub(super) async fn assert_refused(
    world: &World,
    method: Method,
    uri: &str,
    body: Value,
    code: &str,
) {
    let sent = world.builds(method.clone(), uri, Some(body.clone())).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN, "{method} {uri} {body}");
    assert_eq!(sent.body, json!({ "code": code }), "{method} {uri} {body}");
}

/// The body of a new card written as SQL.
pub(super) fn sql_body(dashboard: i64, database: i64, sql: &str, rows: Value) -> Value {
    let mut body = new_card(dashboard, database, Value::Null);
    body["sql_query"] = json!(sql);
    body["rows_sql"] = rows;
    body
}

pub(super) fn sql_preview(sql: &str) -> Value {
    json!({ "sql": sql, "filters": [], "values": {} })
}

pub(super) fn queried(database: i64, sql: &str) -> Value {
    let mut city = filter("city");
    city["values_query"] = json!({ "project_id": database, "sql": sql });
    city
}

/// Every answer about `dashboard` as `cookie` reads it.
pub(super) async fn view(world: &World, cookie: &str, dashboard: i64) -> Value {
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
