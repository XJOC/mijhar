//! What each person is told: where they build, what is locked, and what of a
//! card is theirs to read. And what a role lets them run.

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};

use super::*;
use crate::test_support::locks::{alert_on, public_link, schedule_on};

fn board_view(id: i64) -> String {
    format!("/api/v1/dashboards/{id}")
}

async fn view(world: &World, cookie: &str, dashboard: i64) -> Value {
    let uri = board_view(dashboard);
    let sent = world.send(cookie, Method::GET, &uri, None).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    sent.body
}

/// `(name, can_build)` of every folder of the tree, depth first.
fn folders(tree: &Value, found: &mut Vec<(String, bool)>) {
    for folder in tree.as_array().unwrap() {
        let name = folder["name"].as_str().unwrap().to_owned();
        found.push((name, folder["can_build"].as_bool().unwrap()));
        folders(&folder["folders"], found);
    }
}

#[tokio::test]
async fn the_tree_says_where_each_person_builds() {
    let world = world().await;
    let names = ["Retail", "Sales", "Shops", "People"];
    for (cookie, builds) in [
        (&world.admin, [true, true, true, true]),
        (&world.builder, [false, true, true, false]),
        (&world.reader, [false, false, false, false]),
        (&world.viewer, [false, false, false, false]),
    ] {
        let sent = world
            .send(cookie, Method::GET, "/api/v1/workspace/tree", None)
            .await;
        let mut found = Vec::new();
        folders(&sent.body["projects"], &mut found);
        let expected: Vec<(String, bool)> =
            names.iter().map(|n| (*n).to_owned()).zip(builds).collect();
        assert_eq!(found, expected);
    }
}

#[tokio::test]
async fn a_dashboard_says_who_builds_it_and_what_is_locked() {
    let world = world().await;
    let watched = world
        .question_card(world.on_sales, world.sales, question())
        .await;
    world.sql_card(world.on_sales).await;
    world.queried_filter(world.on_sales).await;
    alert_on(&world.state.pool, watched.id, world.admin_id).await;
    schedule_on(&world.state.pool, world.on_sales, world.admin_id).await;

    let built = view(&world, &world.builder, world.on_sales).await;
    assert_eq!(
        (&built["can_build"], &built["lock"], &built["delete_lock"]),
        (&json!(true), &Value::Null, &json!("alerts"))
    );
    let cards = built["widgets"].as_array().unwrap();
    let locked: Vec<&Value> = cards.iter().map(|card| &card["locked"]).collect();
    assert_eq!(locked, [&json!(true), &json!(false)]);
    assert_eq!(cards[0]["builder"], question());
    assert_eq!(cards[1]["builder"], Value::Null);
    // The SQL of the database they use, and none of the other's.
    assert_eq!(
        (&cards[0]["sql_query"], &cards[0]["rows_sql"]),
        (&json!("SELECT hand_written"), &json!("SELECT admin_rows"))
    );
    for key in ["sql_query", "rows_sql"] {
        assert!(cards[1].get(key).is_none(), "{key} in {}", cards[1]);
    }
    assert!(cards.iter().all(|card| card.get("alerts").is_none()));
    // The SQL on the other database, in a card or behind a filter, is in no
    // answer.
    let text = built.to_string();
    assert!(!text.contains("salaries"), "{text}");

    public_link(&world.state.pool, world.on_sales, world.admin_id).await;
    let built = view(&world, &world.builder, world.on_sales).await;
    assert_eq!(
        (&built["lock"], &built["delete_lock"]),
        (&json!("public_link"), &json!("public_link"))
    );

    // Neither someone who only looks nor the admin is told of a lock.
    for (cookie, can_build) in [(&world.viewer, false), (&world.admin, true)] {
        let seen = view(&world, cookie, world.on_sales).await;
        assert_eq!(
            (&seen["can_build"], &seen["lock"], &seen["delete_lock"]),
            (&json!(can_build), &Value::Null, &Value::Null)
        );
        let cards = seen["widgets"].as_array().unwrap();
        assert!(cards.iter().all(|card| card.get("locked").is_none()));
    }
    let seen = view(&world, &world.viewer, world.on_sales).await;
    assert!(seen["widgets"][0].get("builder").is_none());
    // Where they do not build, a builder is a viewer.
    world
        .question_card(world.on_people, world.sales, question())
        .await;
    let beside = view(&world, &world.builder, world.on_people).await;
    assert_eq!(beside["can_build"], json!(false));
    assert!(beside["widgets"][0].get("builder").is_none());
    assert!(beside["widgets"][0].get("locked").is_none());
}

/// What a run of the card answers: past the permission check it fails only
/// on its database's unset URL.
async fn run(world: &World, cookie: &str, widget: i64) -> Value {
    let uri = format!("/api/v1/widgets/{widget}/run");
    let body = Some(json!({ "filters": {} }));
    world.send(cookie, Method::POST, &uri, body).await.body["code"].clone()
}

#[tokio::test]
async fn a_role_runs_what_its_folders_hold_until_it_is_taken_back() {
    let world = world().await;
    let inside = world
        .question_card(world.on_shops, world.hr, question())
        .await
        .id;
    let outside = world
        .question_card(world.on_root, world.hr, question())
        .await
        .id;
    let role = |folder: i64| json!({ "name": "Readers", "folders": [{ "folder_id": folder, "can_build": false }], "databases": [] });
    let reading = bi_store::repos::roles::list(&world.state.pool)
        .await
        .unwrap()
        .into_iter()
        .find(|role| role.name == "Readers")
        .unwrap()
        .id;
    let uri = format!("/api/v1/admin/roles/{reading}");
    world
        .send(
            &world.admin,
            Method::PUT,
            &uri,
            Some(role(world.sales_folder)),
        )
        .await;
    // No grant on the database is needed to run.
    let ran = json!("source_not_configured");
    assert_eq!(run(&world, &world.reader, inside).await, ran);
    assert_eq!(
        run(&world, &world.reader, outside).await,
        json!("forbidden")
    );

    let sent = world
        .send(&world.admin, Method::PUT, &uri, Some(role(world.people)))
        .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(run(&world, &world.reader, inside).await, json!("forbidden"));
    let shown = board_view(world.on_shops);
    let sent = world.send(&world.reader, Method::GET, &shown, None).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
}
