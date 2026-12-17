//! Saved questions (rule 16 of section 7): who may put one on a board, open
//! it, and run its card. The helpers the other question tests use are here.

use axum::http::{Method, StatusCode};
use bi_store::repos::questions;
use serde_json::{Value, json};

use super::*;

mod suspended;

pub(super) const QUESTIONS: &str = "/api/v1/admin/questions";

/// The body of `POST` and `PUT /admin/questions`, a SQL question without
/// filters.
pub(super) fn question_body(folder: i64, database: i64, sql: &str) -> Value {
    json!({
        "folder_id": folder, "title": "Orders", "chart_type": "table", "project_id": database,
        "sql_query": sql, "rows_sql": null, "builder": null,
        "visual_config": { "x": null, "y": [] }, "filters": []
    })
}

pub(super) fn question_uri(id: i64) -> String {
    format!("{QUESTIONS}/{id}")
}

pub(super) fn placing(dashboard: i64, question: i64) -> Value {
    json!({
        "dashboard_id": dashboard, "question_id": question, "position": 0,
        "width": 2, "height": 2
    })
}

/// A folder the builder has no grant on, and a dashboard in it.
pub(super) async fn unseen(world: &World) -> (i64, i64) {
    let pool = &world.state.pool;
    let folder = fixtures::folder(pool, "Hidden", 1).await.id;
    let dashboard = fixtures::dashboard(pool, folder, "Secret").await.id;
    (folder, dashboard)
}

/// A question the admin saved from `body`.
pub(super) async fn made(world: &World, body: Value) -> i64 {
    let sent = world
        .send(&world.admin, Method::POST, QUESTIONS, Some(body))
        .await;
    assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
    sent.body["id"].as_i64().unwrap()
}

/// A card of the question the admin put on the dashboard.
pub(super) async fn placed(world: &World, dashboard: i64, question: i64) -> i64 {
    let body = placing(dashboard, question);
    let sent = world
        .send(&world.admin, Method::POST, WIDGETS, Some(body))
        .await;
    assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
    sent.body["id"].as_i64().unwrap()
}

pub(super) async fn assert_refused_as(
    world: &World,
    cookie: &str,
    (method, uri): (Method, String),
    body: Option<Value>,
    code: &str,
) {
    let sent = world.send(cookie, method.clone(), &uri, body).await;
    assert_eq!(
        sent.status,
        StatusCode::FORBIDDEN,
        "{method} {uri}: {sent:?}"
    );
    assert_eq!(sent.body, json!({ "code": code }), "{method} {uri}");
}

async fn refused(world: &World, call: (Method, String), body: Option<Value>, code: &str) {
    assert_refused_as(world, &world.builder, call, body, code).await;
}

#[tokio::test]
async fn no_write_of_a_question_is_open_to_whoever_does_not_build() {
    let world = world().await;
    let body = question_body(world.sales_folder, world.sales, "SELECT 1");
    let id = made(&world, body.clone()).await;
    let card = world.plain_card(world.on_sales, world.sales).await.id;
    let calls = [
        (Method::POST, QUESTIONS.to_owned(), Some(body.clone())),
        (Method::PUT, question_uri(id), Some(body)),
        (Method::DELETE, question_uri(id), None),
        (
            Method::POST,
            WIDGETS.to_owned(),
            Some(placing(world.on_sales, id)),
        ),
        (
            Method::POST,
            format!("{WIDGETS}/{card}/question"),
            Some(json!({ "folder_id": world.sales_folder })),
        ),
    ];
    for cookie in [&world.reader, &world.viewer] {
        for (method, uri, body) in calls.clone() {
            assert_refused_as(&world, cookie, (method, uri), body, "forbidden").await;
        }
    }
    assert_eq!(
        world.stored(card).await.question,
        None,
        "nothing was written"
    );
}

#[tokio::test]
async fn a_question_is_written_only_in_folders_they_build_in() {
    let world = world().await;
    let outside = made(&world, question_body(world.people, world.sales, "SELECT 1")).await;
    let inside = made(
        &world,
        question_body(world.sales_folder, world.sales, "SELECT 1"),
    )
    .await;
    let into_people = question_body(world.people, world.sales, "SELECT 1");
    let into_sales = question_body(world.sales_folder, world.sales, "SELECT 1");
    for (call, body) in [
        (
            (Method::POST, QUESTIONS.to_owned()),
            Some(into_people.clone()),
        ),
        // Out of a folder they do not build in, and into one.
        ((Method::PUT, question_uri(outside)), Some(into_sales)),
        ((Method::PUT, question_uri(inside)), Some(into_people)),
        ((Method::DELETE, question_uri(outside)), None),
    ] {
        refused(&world, call, body, "forbidden").await;
    }
    let card = world.plain_card(world.on_sales, world.sales).await.id;
    let theirs = world.plain_card(world.on_people, world.sales).await.id;
    for (card, folder) in [(card, world.people), (theirs, world.sales_folder)] {
        let call = (Method::POST, format!("{WIDGETS}/{card}/question"));
        let body = Some(json!({ "folder_id": folder }));
        refused(&world, call, body, "forbidden").await;
    }
    let call = (Method::POST, WIDGETS.to_owned());
    refused(
        &world,
        call,
        Some(placing(world.on_people, inside)),
        "forbidden",
    )
    .await;
}

#[tokio::test]
async fn adding_a_question_takes_seeing_its_folder_and_using_its_database() {
    let world = world().await;
    let (hidden, _) = unseen(&world).await;
    let folder = world.sales_folder;
    let unread = made(&world, question_body(hidden, world.sales, "SELECT 1")).await;
    let foreign = made(&world, question_body(folder, world.hr, "SELECT 1")).await;
    let mut queried = question_body(folder, world.sales, "SELECT 1");
    queried["filters"] = json!([filter("city")]);
    queried["filters"][0]["values_query"] = json!({ "project_id": world.hr, "sql": "SELECT 1" });
    let queried = made(&world, queried).await;
    for id in [unread, foreign, queried] {
        let call = (Method::POST, WIDGETS.to_owned());
        refused(&world, call, Some(placing(world.on_sales, id)), "forbidden").await;
    }
    assert_eq!(world.written(world.on_sales).await, "[][]");

    let theirs = made(&world, question_body(folder, world.sales, "SELECT 1")).await;
    // One seen but not built in will do.
    let seen = made(&world, question_body(world.people, world.sales, "SELECT 1")).await;
    for id in [theirs, seen] {
        let body = Some(placing(world.on_sales, id));
        let sent = world.builds(Method::POST, WIDGETS, body).await;
        assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
        assert_eq!(sent.body["question"], json!({ "id": id, "open": true }));
    }
    let sent = world
        .builds(Method::POST, WIDGETS, Some(placing(world.on_sales, 999)))
        .await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{sent:?}");
}

#[tokio::test]
async fn a_card_of_a_question_not_seen_is_moved_and_deleted_but_not_written() {
    let world = world().await;
    let (hidden, _) = unseen(&world).await;
    let id = made(&world, question_body(hidden, world.sales, "SELECT 1")).await;
    let card = placed(&world, world.on_sales, id).await;

    let board = format!("/api/v1/dashboards/{}", world.on_sales);
    let sent = world.builds(Method::GET, &board, None).await;
    assert_eq!(
        sent.body["widgets"][0]["question"],
        json!({ "id": id, "open": false })
    );
    let uri = format!("/api/v1/questions/{id}");
    refused(&world, (Method::GET, uri), None, "forbidden").await;

    let content = card_body(world.sales, Value::Null);
    let sent = world
        .builds(Method::PUT, &widget_uri(card), Some(content))
        .await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{sent:?}");
    let place = json!({ "question_id": id, "position": 3, "width": 4, "height": 1 });
    let sent = world
        .builds(Method::PUT, &widget_uri(card), Some(place))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    assert_eq!(sent.body["width"], json!(4));
    let sent = world.builds(Method::DELETE, &widget_uri(card), None).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT, "{sent:?}");
    assert!(questions::get(&world.state.pool, id).await.is_ok());
}

#[tokio::test]
async fn whoever_sees_a_board_runs_its_question_cards_and_opens_only_those_seen() {
    let world = world().await;
    let (hidden, _) = unseen(&world).await;
    let mut body = question_body(hidden, world.sales, "SELECT secret");
    body["filters"] = json!([filter("city")]);
    body["filters"][0]["values_query"] = json!({ "project_id": world.sales, "sql": "SELECT 1" });
    let id = made(&world, body).await;
    let card = placed(&world, world.on_sales, id).await;

    let no_filters = Some(json!({ "filters": {} }));
    let run = format!("/api/v1/widgets/{card}/run");
    let sent = world
        .send(&world.viewer, Method::POST, &run, no_filters.clone())
        .await;
    assert_eq!(sent.body, json!({ "code": "source_not_configured" }));

    let question = format!("/api/v1/questions/{id}");
    for (method, uri, body) in [
        (Method::GET, question.clone(), None),
        (Method::POST, format!("{question}/run"), no_filters),
        (Method::GET, format!("{question}/filters/city/values"), None),
        // A filter it does not have says no more.
        (Method::GET, format!("{question}/filters/gone/values"), None),
    ] {
        for cookie in [&world.viewer, &world.builder] {
            let call = (method.clone(), uri.clone());
            assert_refused_as(&world, cookie, call, body.clone(), "forbidden").await;
        }
    }
    for uri in ["/api/v1/questions", "/api/v1/search/index"] {
        let sent = world.send(&world.viewer, Method::GET, uri, None).await;
        assert!(!sent.body.to_string().contains("secret"), "{uri}");
        let listed = match &sent.body["questions"] {
            Value::Null => &sent.body,
            questions => questions,
        };
        assert_eq!(listed, &json!([]), "{uri}");
    }
}
