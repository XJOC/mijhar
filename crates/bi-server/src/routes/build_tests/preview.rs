//! `preview-sql` for someone who is not an admin.

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};

use super::*;

#[tokio::test]
async fn a_preview_takes_sql_or_a_question_of_a_database_the_user_uses() {
    let world = world().await;
    let sql = json!({ "sql": "SELECT 1", "filters": [], "values": {} });
    for cookie in [&world.builder, &world.admin] {
        for body in [preview_body(question()), sql.clone()] {
            let uri = preview_uri(world.sales);
            let sent = world.send(cookie, Method::POST, &uri, Some(body)).await;
            // Past every check, the preview fails only on the database's unset URL.
            assert_eq!(sent.status, StatusCode::SERVICE_UNAVAILABLE, "{sent:?}");
            assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
        }
    }
    // An admin previews on any database, with expressions of their own.
    let body = Some(preview_body(with_computed("price * 3")));
    let sent = world
        .send(&world.admin, Method::POST, &preview_uri(world.hr), body)
        .await;
    assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
}

#[tokio::test]
async fn a_preview_takes_exactly_one_of_sql_and_a_question() {
    let world = world().await;
    let mut both = preview_body(question());
    both["sql"] = json!("SELECT 1");
    let neither = json!({ "filters": [], "values": {} });
    for cookie in [&world.admin, &world.builder] {
        for body in [both.clone(), neither.clone()] {
            let uri = preview_uri(world.sales);
            let sent = world
                .send(cookie, Method::POST, &uri, Some(body.clone()))
                .await;
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
            assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{body}");
        }
    }
}

/// A preview names no card any more: what may be written depends on the
/// database alone.
#[tokio::test]
async fn a_preview_names_no_card() {
    let world = world().await;
    let card = world.plain_card(world.on_sales, world.sales).await;
    for cookie in [&world.admin, &world.builder] {
        let mut body = preview_body(question());
        body["widget_id"] = json!(card.id);
        let uri = preview_uri(world.sales);
        let sent = world.send(cookie, Method::POST, &uri, Some(body)).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{sent:?}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    }
}

/// A filter's values query beside the preview is SQL too.
#[tokio::test]
async fn a_previews_values_query_follows_its_database() {
    let world = world().await;
    let with_query = |database: i64| -> Value {
        let mut body = preview_body(question());
        body["filters"] = json!([filter("city")]);
        body["filters"][0]["values_query"] =
            json!({ "project_id": database, "sql": "SELECT name FROM cities" });
        body
    };
    let uri = preview_uri(world.sales);
    let sent = world
        .builds(Method::POST, &uri, Some(with_query(world.hr)))
        .await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN, "{sent:?}");
    assert_eq!(sent.body, json!({ "code": "sql_not_allowed" }));
    assert!(fixtures::query_logs(&world.state.pool).await.is_empty());
    let sent = world
        .builds(Method::POST, &uri, Some(with_query(world.sales)))
        .await;
    assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
}
