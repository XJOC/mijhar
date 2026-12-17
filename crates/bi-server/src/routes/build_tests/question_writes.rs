//! What a builder writes of a saved question: their own SQL and builder
//! questions on a database they use, and on any other the title and the looks
//! alone.

use axum::http::{Method, StatusCode};
use bi_store::repos::questions;
use serde_json::{Value, json};

use super::questions::{QUESTIONS, assert_refused_as, made, question_body, question_uri};
use super::*;

async fn refused(world: &World, call: (Method, String), body: Value, code: &str) {
    assert_refused_as(world, &world.builder, call, Some(body), code).await;
}

fn queried(database: i64, sql: &str) -> Value {
    let mut one = filter("city");
    one["values_query"] = json!({ "project_id": database, "sql": sql });
    one
}

#[tokio::test]
async fn on_a_database_they_use_a_builder_writes_what_an_admin_does() {
    let world = world().await;
    let folder = world.sales_folder;
    let mut body = question_body(folder, world.sales, "SELECT 1");
    body["rows_sql"] = json!("SELECT 2");
    body["filters"] = json!([queried(world.sales, "SELECT 3")]);
    let sent = world
        .builds(Method::POST, QUESTIONS, Some(body.clone()))
        .await;
    assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
    assert_eq!(
        (&sent.body["sql_query"], &sent.body["rows_sql"]),
        (&json!("SELECT 1"), &json!("SELECT 2"))
    );
    let id = sent.body["id"].as_i64().unwrap();
    body["title"] = json!("All");
    body["sql_query"] = json!("SELECT 4");
    let sent = world
        .builds(Method::PUT, &question_uri(id), Some(body.clone()))
        .await;
    assert_eq!(sent.body["sql_query"], json!("SELECT 4"), "{sent:?}");

    // The SQL of a builder question is the server's.
    let mut asked = question_body(folder, world.sales, "");
    asked["builder"] = question();
    let sent = world
        .builds(Method::POST, QUESTIONS, Some(asked.clone()))
        .await;
    assert_eq!(sent.body["sql_query"], json!(QUESTION_SQL), "{sent:?}");
    asked["sql_query"] = json!("SELECT secret");
    let call = (Method::POST, QUESTIONS.to_owned());
    refused(&world, call, asked, "sql_not_allowed").await;

    // Nothing for a database they do not use: neither the question nor the
    // values of one of its filters.
    let call = (Method::POST, QUESTIONS.to_owned());
    let other = question_body(folder, world.hr, "SELECT 1");
    refused(&world, call, other.clone(), "forbidden").await;
    let call = (Method::PUT, question_uri(id));
    refused(&world, call, other, "forbidden").await;
    let mut listed = body.clone();
    listed["filters"] = json!([queried(world.hr, "SELECT secret")]);
    let call = (Method::PUT, question_uri(id));
    refused(&world, call, listed.clone(), "sql_not_allowed").await;
    let call = (Method::POST, QUESTIONS.to_owned());
    refused(&world, call, listed, "sql_not_allowed").await;

    let sent = world.builds(Method::DELETE, &question_uri(id), None).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT, "{sent:?}");
}

/// A question the admin wrote on `hr`, which the builder does not use.
async fn foreign_question(world: &World) -> (i64, Value) {
    let mut body = question_body(world.sales_folder, world.hr, "SELECT secret");
    body["rows_sql"] = json!("SELECT secret_rows");
    body["visual_config"] = json!({ "x": null, "y": [], "click": "off" });
    body["filters"] = json!([queried(world.hr, "SELECT secret_names")]);
    let id = made(world, body.clone()).await;
    (id, body)
}

/// The question as the builder sends it back: no SQL, which they are not
/// given, and the rest as read.
fn sent_back(world: &World) -> Value {
    let mut body = question_body(world.sales_folder, world.hr, "");
    body["filters"] = json!([filter("city")]);
    body
}

/// Every change of the question beyond its title and looks is refused.
async fn refused_changes(world: &World, id: i64) {
    let with = |field: &str, value: Value| {
        let mut body = sent_back(world);
        body[field] = value;
        body
    };
    let mut relabelled = filter("city");
    relabelled["label"] = json!("Town");
    for (body, code) in [
        (with("project_id", json!(world.sales)), "forbidden"),
        (with("builder", question()), "forbidden"),
        (with("sql_query", json!("SELECT 1")), "sql_not_allowed"),
        (with("rows_sql", json!("SELECT 1")), "sql_not_allowed"),
        (with("filters", json!([relabelled])), "edit_locked"),
        (with("filters", json!([])), "edit_locked"),
        (
            with("filters", json!([filter("city"), filter("more")])),
            "edit_locked",
        ),
        (with("folder_id", json!(world.shops)), "edit_locked"),
    ] {
        let call = (Method::PUT, question_uri(id));
        refused(world, call, body, code).await;
    }
}

#[tokio::test]
async fn on_a_database_they_do_not_use_a_builder_changes_the_looks_alone() {
    let world = world().await;
    let (id, _) = foreign_question(&world).await;
    let uri = format!("/api/v1/questions/{id}");
    let read = world.builds(Method::GET, &uri, None).await.body;
    assert!(read.get("sql_query").is_none() && read.get("rows_sql").is_none());
    assert_eq!(read["builder"], Value::Null);
    assert_eq!(read["can_build"], json!(true));
    assert!(!read.to_string().contains("secret"), "{read}");

    let mut looks = sent_back(&world);
    looks["title"] = json!("Mine");
    looks["chart_type"] = json!("bar");
    let sent = world
        .builds(Method::PUT, &question_uri(id), Some(looks))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let stored = questions::get(&world.state.pool, id).await.unwrap();
    assert_eq!(stored.title, "Mine");
    assert_eq!(
        (stored.sql_query.as_str(), stored.rows_sql.as_deref()),
        ("SELECT secret", Some("SELECT secret_rows"))
    );
    assert_eq!(
        stored.filters[0].values_query.as_ref().unwrap().sql,
        "SELECT secret_names"
    );
    // The click would run the admin's rows query, so it stays off.
    assert_eq!(
        stored.visual_config.click,
        Some(bi_store::json_fields::Click::Off)
    );

    refused_changes(&world, id).await;
    assert_eq!(questions::get(&world.state.pool, id).await.unwrap(), stored);

    // Using the database, they move it and write it.
    world.browses_hr().await;
    let mut body = sent_back(&world);
    body["folder_id"] = json!(world.shops);
    body["sql_query"] = json!("SELECT 9");
    let sent = world
        .builds(Method::PUT, &question_uri(id), Some(body))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    assert_eq!(sent.body["sql_query"], json!("SELECT 9"));
}

#[tokio::test]
async fn a_values_query_of_another_database_stays_on_a_question_of_theirs() {
    let world = world().await;
    let mut body = question_body(world.sales_folder, world.sales, "SELECT 1");
    body["filters"] = json!([queried(world.hr, "SELECT secret")]);
    let id = made(&world, body.clone()).await;
    let mut kept = question_body(world.sales_folder, world.sales, "SELECT 2");
    kept["filters"] = json!([filter("city"), filter("more")]);
    let sent = world
        .builds(Method::PUT, &question_uri(id), Some(kept.clone()))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let stored = questions::get(&world.state.pool, id).await.unwrap();
    assert_eq!(
        stored.filters[0].values_query.as_ref().unwrap().sql,
        "SELECT secret"
    );
    kept["filters"] = json!([filter("more")]);
    let call = (Method::PUT, question_uri(id));
    refused(&world, call, kept, "edit_locked").await;
}

#[tokio::test]
async fn saving_a_card_takes_using_its_database_and_the_values_copied() {
    let world = world().await;
    let save = |card: i64| (Method::POST, format!("{WIDGETS}/{card}/question"));
    let folder = json!({ "folder_id": world.sales_folder });
    let foreign = world.sql_card(world.on_sales).await.id;
    refused(&world, save(foreign), folder.clone(), "forbidden").await;

    // The card is theirs, but a filter it names reads from `hr`.
    world.queried_filter(world.on_sales).await;
    let named = fixtures::sql_widget(
        &world.state.pool,
        world.on_sales,
        world.sales,
        "SELECT {{city}}",
    )
    .await
    .id;
    refused(&world, save(named), folder.clone(), "forbidden").await;

    let plain = world.plain_card(world.on_sales, world.sales).await.id;
    let sent = world
        .builds(Method::POST, &save(plain).1, Some(folder))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    assert_eq!(sent.body["question"]["open"], json!(true));
}

pub(super) async fn protect_hr(world: &World) {
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(world.hr)
        .execute(&world.state.pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn protected_primary_and_filter_sources_hold_even_redacted_edits_and_deletion() {
    let world = world().await;
    let primary = made(
        &world,
        question_body(world.sales_folder, world.hr, "SELECT 1"),
    )
    .await;
    let looks = question_body(world.sales_folder, world.hr, "");
    let mut body = question_body(world.sales_folder, world.sales, "SELECT 1");
    body["filters"] = json!([queried(world.hr, "SELECT 2")]);
    let secondary = made(&world, body).await;
    protect_hr(&world).await;

    let mut redacted = question_body(world.sales_folder, world.sales, "SELECT 3");
    redacted["filters"] = json!([filter("city")]);
    for (id, mut edit) in [(primary, looks), (secondary, redacted)] {
        let before = questions::get(&world.state.pool, id).await.unwrap();
        edit["title"] = json!("Changed");
        for folder in [world.sales_folder, world.shops] {
            edit["folder_id"] = json!(folder);
            refused(
                &world,
                (Method::PUT, question_uri(id)),
                edit.clone(),
                "forbidden",
            )
            .await;
        }
        assert_refused_as(
            &world,
            &world.builder,
            (Method::DELETE, question_uri(id)),
            None,
            "forbidden",
        )
        .await;
        assert_eq!(questions::get(&world.state.pool, id).await.unwrap(), before);
    }
}

#[tokio::test]
async fn new_protected_sources_cannot_replace_an_independent_question() {
    let world = world().await;
    let plain = question_body(world.sales_folder, world.sales, "SELECT 1");
    let id = made(&world, plain.clone()).await;
    protect_hr(&world).await;
    let mut secondary = plain.clone();
    secondary["filters"] = json!([queried(world.hr, "SELECT 2")]);
    for body in [
        question_body(world.sales_folder, world.hr, "SELECT 2"),
        secondary,
    ] {
        refused(
            &world,
            (Method::PUT, question_uri(id)),
            body.clone(),
            "forbidden",
        )
        .await;
        refused(
            &world,
            (Method::POST, QUESTIONS.to_owned()),
            body,
            "forbidden",
        )
        .await;
    }
    let sent = world
        .builds(Method::PUT, &question_uri(id), Some(plain))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
}
