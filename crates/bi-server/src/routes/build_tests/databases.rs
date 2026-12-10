//! A database the builder does not browse: none of its tables, and no new
//! question on it.

use axum::http::{Method, StatusCode};
use bi_store::repos::widgets;
use serde_json::{Value, json};

use super::*;
use crate::test_support::roles;

async fn assert_forbidden(world: &World, method: Method, uri: &str, body: Option<Value>) {
    let sent = world.builds(method.clone(), uri, body.clone()).await;
    assert_eq!(
        sent.status,
        StatusCode::FORBIDDEN,
        "{method} {uri} {body:?}"
    );
    assert_eq!(sent.body, json!({ "code": "forbidden" }), "{method} {uri}");
}

#[tokio::test]
async fn its_tables_previews_and_new_questions_are_forbidden() {
    let world = world().await;
    let hr = world.hr;
    for uri in [
        format!("/api/v1/projects/{hr}/schema"),
        format!("/api/v1/projects/{hr}/labels"),
        format!("/api/v1/projects/{hr}/tables/salaries/rows"),
        format!("/api/v1/projects/{hr}/tables/salaries/export.csv"),
    ] {
        assert_forbidden(&world, Method::GET, &uri, None).await;
    }
    // A database that does not exist answers the same as one not granted.
    for database in [hr, 999] {
        let preview = Some(preview_body(question()));
        assert_forbidden(&world, Method::POST, &preview_uri(database), preview).await;
        let new = Some(new_card(world.on_sales, database, question()));
        assert_forbidden(&world, Method::POST, WIDGETS, new).await;
    }
    let cards = widgets::list(&world.state.pool, world.on_sales)
        .await
        .unwrap();
    assert!(cards.is_empty());
    assert!(fixtures::query_logs(&world.state.pool).await.is_empty());
}

#[tokio::test]
async fn a_question_on_it_keeps_its_looks_only() {
    let world = world().await;
    let card = world
        .question_card(world.on_sales, world.hr, question())
        .await;
    let uri = widget_uri(card.id);
    let mut changed = question();
    changed["table"] = json!("salaries");
    assert_forbidden(
        &world,
        Method::PUT,
        &uri,
        Some(card_body(world.hr, changed.clone())),
    )
    .await;

    // The same question, renamed and resized.
    let mut looks = card_body(world.hr, question());
    looks["title"] = json!("Headcount");
    let sent = world.builds(Method::PUT, &uri, Some(looks)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let stored = world.stored(card.id).await;
    assert_eq!(
        (stored.title.as_str(), stored.sql_query.as_str()),
        ("Headcount", "SELECT hand_written")
    );

    // Taken to a database they browse, it is written for that one.
    let moved = card_body(world.sales, changed);
    let sent = world.builds(Method::PUT, &uri, Some(moved)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let stored = world.stored(card.id).await;
    assert_eq!(stored.project_id, Some(world.sales));
    assert!(stored.sql_query.ends_with("FROM `salaries`"));
    // And not back again.
    assert_forbidden(
        &world,
        Method::PUT,
        &uri,
        Some(card_body(world.hr, question())),
    )
    .await;
}

/// A database that is off is browsed by an admin alone, granted or not.
#[tokio::test]
async fn a_database_that_is_off_takes_no_new_question() {
    let world = world().await;
    let off = fixtures::project(&world.state.pool, "old", false).await.id;
    let grants = [(world.sales_folder, true)];
    let role = roles::role(&world.state.pool, "Archivists", &grants, &[off]).await;
    let (_, cookie) = roles::holder(&world.state.pool, "o@x.com", role).await;
    for (uri, body) in [
        (
            WIDGETS.to_owned(),
            new_card(world.on_sales, off, question()),
        ),
        (preview_uri(off), preview_body(question())),
    ] {
        let sent = world.send(&cookie, Method::POST, &uri, Some(body)).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{uri}");
    }
}
