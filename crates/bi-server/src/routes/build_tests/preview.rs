//! `preview-sql` with a question in place of SQL.

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};

use super::*;

#[tokio::test]
async fn a_preview_takes_a_question_from_a_builder_and_an_admin() {
    let world = world().await;
    let uri = preview_uri(world.sales);
    for cookie in [&world.builder, &world.admin] {
        let body = Some(preview_body(question()));
        let sent = world.send(cookie, Method::POST, &uri, body).await;
        // Past every check, the preview fails only on the database's unset URL.
        assert_eq!(sent.status, StatusCode::SERVICE_UNAVAILABLE, "{sent:?}");
        assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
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
    for body in [both, json!({ "filters": [], "values": {} })] {
        let sent = world
            .send(
                &world.admin,
                Method::POST,
                &preview_uri(world.sales),
                Some(body.clone()),
            )
            .await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{body}");
    }
    // Without a question, a builder has sent nothing to run.
    let empty = Some(json!({ "filters": [], "values": {} }));
    let sent = world
        .builds(Method::POST, &preview_uri(world.sales), empty)
        .await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
}

/// A card lends its expressions to a question of its own database and table
/// only: run anywhere else, the admin's expression means something they did
/// not write. A question without one is previewed wherever it is asked.
#[tokio::test]
async fn a_card_lends_its_expressions_only_on_its_database_and_table() {
    let world = world().await;
    world.browses_hr().await;
    let kept = with_computed("price * 2");
    let card = world
        .question_card(world.on_sales, world.hr, kept.clone())
        .await;
    let named = |def: Value| {
        let mut body = preview_body(def);
        body["widget_id"] = json!(card.id);
        Some(body)
    };
    let mut other_table = kept.clone();
    other_table["table"] = json!("salaries");
    for (database, def) in [(world.sales, kept.clone()), (world.hr, other_table)] {
        let sent = world
            .builds(Method::POST, &preview_uri(database), named(def))
            .await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{sent:?}");
        assert_eq!(sent.body, json!({ "code": "sql_not_allowed" }));
    }
    assert!(fixtures::query_logs(&world.state.pool).await.is_empty());
    // Past every check, the preview fails only on the database's unset URL.
    for (database, def) in [(world.hr, kept), (world.sales, question())] {
        let sent = world
            .builds(Method::POST, &preview_uri(database), named(def))
            .await;
        assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
    }
}

/// The card a preview names is one the builder edits.
#[tokio::test]
async fn a_preview_names_only_a_card_the_builder_builds() {
    let world = world().await;
    let beside = world
        .question_card(world.on_people, world.sales, with_computed("price * 2"))
        .await;
    let mut body = preview_body(with_computed("price * 2"));
    body["widget_id"] = json!(beside.id);
    let sent = world
        .builds(Method::POST, &preview_uri(world.sales), Some(body.clone()))
        .await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert_eq!(sent.body, json!({ "code": "forbidden" }));
    body["widget_id"] = json!(999);
    let sent = world
        .builds(Method::POST, &preview_uri(world.sales), Some(body))
        .await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
}
