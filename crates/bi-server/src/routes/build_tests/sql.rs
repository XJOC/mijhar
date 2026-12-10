//! No SQL from anyone but an admin: not as a card's query or rows source, not
//! as a filter's values query, not as an expression, not to preview. Nothing
//! of what they send is stored.

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};

use super::*;

async fn assert_no_sql(world: &World, method: Method, uri: &str, body: Value) {
    let sent = world.builds(method.clone(), uri, Some(body.clone())).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN, "{method} {uri} {body}");
    assert_eq!(
        sent.body,
        json!({ "code": "sql_not_allowed" }),
        "{method} {uri} {body}"
    );
}

#[tokio::test]
async fn card_sql_and_rows_sql_are_refused_on_every_kind_of_card() {
    let world = world().await;
    let sql = world.sql_card(world.on_sales).await;
    let asked = world
        .question_card(world.on_sales, world.sales, question())
        .await;
    let text = world.text_card(world.on_sales).await;
    let before = world.written(world.on_sales).await;
    let evil = [("sql_query", "SELECT evil"), ("rows_sql", "SELECT evil")];
    // Written again exactly as it is, it is still SQL from the builder.
    let same = [
        ("sql_query", "SELECT secret FROM salaries"),
        ("sql_query", " "),
        ("rows_sql", ""),
    ];
    for (field, value) in evil.into_iter().chain(same) {
        let bodies = [
            (sql.id, {
                let mut body = card_body(world.hr, Value::Null);
                body[field] = json!(value);
                body
            }),
            (asked.id, {
                let mut body = card_body(world.sales, question());
                body[field] = json!(value);
                body
            }),
            (text.id, {
                let mut body = text_body();
                body[field] = json!(value);
                body
            }),
        ];
        for (card, body) in bodies {
            assert_no_sql(&world, Method::PUT, &widget_uri(card), body).await;
        }
        let mut new = new_card(world.on_sales, world.sales, question());
        new[field] = json!(value);
        assert_no_sql(&world, Method::POST, WIDGETS, new).await;
        // A SQL card of their own.
        let mut written = new_card(world.on_sales, world.sales, Value::Null);
        written[field] = json!(value);
        assert_no_sql(&world, Method::POST, WIDGETS, written).await;
    }
    assert_eq!(world.written(world.on_sales).await, before);
}

#[tokio::test]
async fn a_values_query_is_refused_and_the_saved_one_stays() {
    let world = world().await;
    world.queried_filter(world.on_sales).await;
    let before = world.written(world.on_sales).await;
    let uri = board_uri(world.on_sales);
    for sql in ["SELECT evil", "SELECT names FROM salaries", ""] {
        let mut queried = filter("city");
        queried["values_query"] = json!({ "project_id": world.sales, "sql": sql });
        let body = board_body(world.sales_folder, json!([queried]));
        assert_no_sql(&world, Method::PUT, &uri, body.clone()).await;
        assert_no_sql(&world, Method::POST, BOARDS, body).await;
    }
    assert_eq!(world.written(world.on_sales).await, before);

    // Saved without the query, the filter keeps it, and the answer does not
    // show its SQL.
    let body = board_body(world.sales_folder, json!([filter("city")]));
    let sent = world.builds(Method::PUT, &uri, Some(body)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    assert_eq!(
        sent.body["filters"][0]["values_query"],
        json!({ "project_id": world.hr })
    );
    assert_eq!(world.written(world.on_sales).await, before);
}

#[tokio::test]
async fn an_expression_the_saved_card_does_not_have_is_refused() {
    let world = world().await;
    let kept = with_computed("price * 2");
    let card = world
        .question_card(world.on_sales, world.sales, kept.clone())
        .await;
    let other = world
        .question_card(world.on_sales, world.sales, question())
        .await;
    let before = world.written(world.on_sales).await;

    let mut renamed = kept.clone();
    renamed["computed"][0]["name"] = json!("other");
    renamed["columns"][0]["computed"] = json!("other");
    let mut retyped = kept.clone();
    retyped["computed"][0]["type"] = json!("text");
    let mut added = kept.clone();
    added["computed"]
        .as_array_mut()
        .unwrap()
        .push(json!({ "name": "b", "expr": "SLEEP(9)", "type": "number" }));
    let sent_over = [
        with_computed("SLEEP(9)"),
        with_computed("price * 2 "),
        renamed,
        retyped,
        added,
    ];
    for def in sent_over {
        let body = card_body(world.sales, def.clone());
        assert_no_sql(&world, Method::PUT, &widget_uri(card.id), body).await;
        // A new card has no saved expression at all, so even a copy is one.
        let new = new_card(world.on_sales, world.sales, def.clone());
        assert_no_sql(&world, Method::POST, WIDGETS, new).await;
        let mut preview = preview_body(def.clone());
        preview["widget_id"] = json!(card.id);
        assert_no_sql(&world, Method::POST, &preview_uri(world.sales), preview).await;
        let bare = preview_body(def);
        assert_no_sql(&world, Method::POST, &preview_uri(world.sales), bare).await;
    }
    let new = new_card(world.on_sales, world.sales, kept.clone());
    assert_no_sql(&world, Method::POST, WIDGETS, new).await;
    let preview = preview_body(kept);
    assert_no_sql(&world, Method::POST, &preview_uri(world.sales), preview).await;
    // Another card does not lend its expression.
    let borrowed = card_body(world.sales, with_computed("price * 2"));
    assert_no_sql(&world, Method::PUT, &widget_uri(other.id), borrowed).await;
    assert_eq!(world.written(world.on_sales).await, before);
}

/// An expression the card has is kept only where the admin wrote it: on the
/// card's database and table.
#[tokio::test]
async fn a_kept_expression_keeps_its_database_and_table() {
    let world = world().await;
    world.browses_hr().await;
    let kept = with_computed("price * 2");
    let card = world
        .question_card(world.on_sales, world.hr, kept.clone())
        .await;
    // Without a rows source, nothing but the expression holds the database.
    let id = card.id;
    let input = WidgetInput {
        rows_sql: None,
        ..fixtures::input_of(card)
    };
    let card = widgets::update(&world.state.pool, id, &input)
        .await
        .unwrap();
    let before = world.written(world.on_sales).await;
    let mut other_table = kept.clone();
    other_table["table"] = json!("salaries");
    for body in [
        card_body(world.sales, kept.clone()),
        card_body(world.hr, other_table),
    ] {
        assert_no_sql(&world, Method::PUT, &widget_uri(card.id), body).await;
    }
    assert_eq!(world.written(world.on_sales).await, before);
    // The question moves without the expression.
    let moved = Some(card_body(world.sales, question()));
    let sent = world.builds(Method::PUT, &widget_uri(card.id), moved).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
}

/// The refusal comes before any SQL is written, so a definition that is also
/// broken answers the same.
#[tokio::test]
async fn the_expression_is_refused_before_the_definition_is_judged() {
    let world = world().await;
    let mut broken = with_computed("SLEEP(9)");
    broken["table"] = json!("");
    let body = new_card(world.on_sales, world.sales, broken.clone());
    assert_no_sql(&world, Method::POST, WIDGETS, body).await;
    let preview = preview_body(broken);
    assert_no_sql(&world, Method::POST, &preview_uri(world.sales), preview).await;
}

#[tokio::test]
async fn a_preview_takes_no_sql_from_a_builder() {
    let world = world().await;
    let uri = preview_uri(world.sales);
    for sql in ["SELECT 1", ""] {
        let body = json!({ "sql": sql, "filters": [], "values": {} });
        assert_no_sql(&world, Method::POST, &uri, body).await;
        let mut both = preview_body(question());
        both["sql"] = json!(sql);
        assert_no_sql(&world, Method::POST, &uri, both).await;
    }
    let mut queried = preview_body(question());
    queried["filters"] = json!([filter("city")]);
    queried["filters"][0]["values_query"] =
        json!({ "project_id": world.sales, "sql": "SELECT evil" });
    assert_no_sql(&world, Method::POST, &uri, queried).await;
    assert!(fixtures::query_logs(&world.state.pool).await.is_empty());
}

/// An expression the card has may be kept, and moved about the question.
#[tokio::test]
async fn a_saved_expression_stays_with_its_card() {
    let world = world().await;
    let card = world
        .question_card(world.on_sales, world.sales, with_computed("price * 2"))
        .await;
    let mut def = with_computed("price * 2");
    def["columns"] = json!([]);
    def["measures"] = json!([{ "fn": "sum", "column": { "computed": "double" }, "as": "sum" }]);
    let mut preview = preview_body(def.clone());
    preview["widget_id"] = json!(card.id);
    let sent = world
        .builds(Method::POST, &preview_uri(world.sales), Some(preview))
        .await;
    // Past every check, the preview fails only on the database's unset URL.
    assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
    let sent = world
        .builds(
            Method::PUT,
            &widget_uri(card.id),
            Some(card_body(world.sales, def)),
        )
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let stored = world.stored(card.id).await;
    assert_eq!(
        stored.sql_query,
        "SELECT SUM(price * 2) AS `sum`\nFROM `orders`"
    );
}
