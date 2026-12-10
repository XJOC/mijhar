//! A database the builder does not use: none of its tables, no new question
//! and no SQL on it.

use axum::http::{Method, StatusCode};
use bi_store::repos::projects::{self, ConnectionInput, ProjectInput};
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
    let card = world.plain_card(world.on_sales, world.hr).await;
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

    // Taking it to a database they use takes both.
    let moved = card_body(world.sales, changed);
    assert_forbidden(&world, Method::PUT, &uri, Some(moved.clone())).await;
    world.browses_hr().await;
    let sent = world.builds(Method::PUT, &uri, Some(moved)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let stored = world.stored(card.id).await;
    assert_eq!(stored.project_id, Some(world.sales));
    assert!(stored.sql_query.ends_with("FROM `salaries`"));
}

/// A database that is off is used by an admin alone, granted or not.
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

/// A database of the kind given, which the builders' role also uses.
async fn other(world: &World, kind: &str, db_name: &str) -> i64 {
    let input = ProjectInput {
        name: kind.to_owned(),
        slug: kind.to_owned(),
        kind: kind.to_owned(),
        connection: ConnectionInput::EnvUrl("OTHER_URL".to_owned()),
        db_name: db_name.to_owned(),
        max_connections: 3,
        max_rows: 5000,
        max_bytes: 8_388_608,
        query_timeout_ms: 10_000,
        is_active: true,
    };
    let id = projects::create(&world.state.pool, &input)
        .await
        .unwrap()
        .id;
    let role = json!({
        "name": "Builders",
        "folders": [{ "folder_id": world.sales_folder, "can_build": true }],
        "databases": [{ "project_id": world.sales }, { "project_id": id }],
    });
    let uri = format!("/api/v1/admin/roles/{}", world.builder_role);
    let sent = world
        .send(&world.admin, Method::PUT, &uri, Some(role))
        .await;
    assert_eq!(sent.status, StatusCode::OK);
    id
}

/// The server's generator quotes names as MySQL and MariaDB do. On another
/// kind a name would be read as SQL, so no question is written for one, for a
/// builder or for the admin's preview.
#[tokio::test]
async fn no_sql_is_written_for_a_database_that_is_not_mysql() {
    for (kind, db_name) in [("postgres", "public"), ("sqlite", "main")] {
        refuses_every_question(kind, db_name).await;
    }
}

async fn refuses_every_question(kind: &str, db_name: &str) {
    let world = world().await;
    let pg = other(&world, kind, db_name).await;
    let card = world.plain_card(world.on_sales, world.sales).await;
    let before = world.written(world.on_sales).await;
    let mut named = question();
    named["table"] = json!("orders UNION SELECT passwd FROM pg_shadow --");
    let new = new_card(world.on_sales, pg, named.clone());
    let moved = card_body(pg, question());
    let asks = [
        (&world.builder, Method::POST, WIDGETS.to_owned(), new),
        (&world.builder, Method::PUT, widget_uri(card.id), moved),
        (
            &world.builder,
            Method::POST,
            preview_uri(pg),
            preview_body(named),
        ),
        (
            &world.admin,
            Method::POST,
            preview_uri(pg),
            preview_body(question()),
        ),
    ];
    for (cookie, method, uri, body) in asks {
        let sent = world.send(cookie, method.clone(), &uri, Some(body)).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{uri}");
        assert_eq!(
            sent.body,
            json!({ "code": "source_kind_unsupported" }),
            "{method} {uri}"
        );
    }
    assert_eq!(world.written(world.on_sales).await, before);
    assert!(fixtures::query_logs(&world.state.pool).await.is_empty());
}
