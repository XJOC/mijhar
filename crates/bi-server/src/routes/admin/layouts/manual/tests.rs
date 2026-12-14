use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::tabs;
use serde_json::{Value, json};
use sqlx::SqlitePool;

use super::super::{matching, read};
use crate::test_support::{self, call, fixtures, signed_in};

const PREVIEW: &str = "/api/v1/admin/metabase-layouts/manual";
const APPLY: &str = "/api/v1/admin/metabase-layouts";

async fn board(pool: &SqlitePool) -> i64 {
    let folder = fixtures::folder(pool, "Store", 0).await;
    let project = fixtures::project(pool, "demo", true).await;
    let id = fixtures::dashboard(pool, folder.id, "Store").await.id;
    fixtures::widget(pool, id, project.id, "One", 0).await;
    fixtures::widget(pool, id, project.id, "Two", 1).await;
    id
}

fn remote() -> Value {
    json!({"id":800, "name":"Store","dashcards":[
        {"card_id":55,"card":{"name":"One","dataset_query":{"unused":true}},"col":12,"row":0,"size_x":12,"size_y":3},
        {"card_id":56,"card":{"name":"Renamed"},"col":0,"row":0,"size_x":12,"size_y":3}
    ]})
}

fn pairing(item: &Value) -> Value {
    let manual = &item["manual"];
    json!({"id":item["id"],"fingerprint":manual["fingerprint"],
        "sources":manual["sources"],"matches":manual["matches"]})
}

#[tokio::test]
async fn a_renamed_card_can_be_paired_in_preview_before_applying() {
    let (_dir, state) = test_support::state().await.unwrap();
    let id = board(&state.pool).await;
    let (_, admin) = signed_in(&state.pool, "admin@example.org", Role::Admin, 3600)
        .await
        .unwrap();
    let file = json!({"dashboards":[remote()]});
    let response = call(
        &state,
        Method::POST,
        &format!("{APPLY}/file"),
        &admin,
        Some(file),
    )
    .await
    .unwrap();
    let item = &response.body["items"][0];
    let cards = read(&state.pool, id).await.unwrap().cards;
    let mut body = pairing(item);
    assert_eq!(body["matches"], json!([cards[0].id, null]));
    assert_eq!(body["sources"][1]["name"], "Renamed");
    assert!(!body.to_string().contains("dataset_query"));
    body["matches"][1] = json!(cards[1].id);
    let result = call(&state, Method::POST, PREVIEW, &admin, Some(body.clone()))
        .await
        .unwrap();
    assert_eq!(result.status, StatusCode::OK);
    assert_eq!(result.body["status"], "ready");
    assert_eq!(result.body["manual"]["matches"], body["matches"]);
    assert_eq!(result.body["coverage"]["matched"], 2);
    assert!(
        read(&state.pool, id).await.unwrap().cards[0]
            .grid_col
            .is_none()
    );
    let plans = json!({"boards":[result.body["plan"]]});
    let saved = call(&state, Method::PUT, APPLY, &admin, Some(plans))
        .await
        .unwrap();
    assert_eq!(saved.status, StatusCode::NO_CONTENT);
    let saved = read(&state.pool, id).await.unwrap().cards;
    assert_eq!(
        saved.iter().find(|c| c.id == cards[1].id).unwrap().grid_col,
        Some(1)
    );
    assert_eq!(
        saved.iter().find(|c| c.id == cards[0].id).unwrap().grid_col,
        Some(13)
    );
    let stale = call(&state, Method::POST, PREVIEW, &admin, Some(body))
        .await
        .unwrap();
    assert_eq!(stale.status, StatusCode::CONFLICT);
}

#[tokio::test]
async fn ambiguous_sources_need_explicit_distinct_targets() {
    let (_dir, state) = test_support::state().await.unwrap();
    let id = board(&state.pool).await;
    let (_, admin) = signed_in(&state.pool, "admin@example.org", Role::Admin, 3600)
        .await
        .unwrap();
    let mut input = remote();
    input["dashcards"][1]["card"]["name"] = json!("One");
    let review = matching::review(
        read(&state.pool, id).await.unwrap(),
        serde_json::from_value(input).unwrap(),
    )
    .unwrap();
    let item = serde_json::to_value(review).unwrap();
    assert_eq!(item["status"], "ambiguous");
    let mut body = pairing(&item);
    let cards = read(&state.pool, id).await.unwrap().cards;
    for invalid in [
        json!([cards[0].id, cards[0].id]),
        json!([cards[0].id, 99999]),
        json!([cards[0].id]),
        json!([null, null]),
    ] {
        body["matches"] = invalid;
        let result = call(&state, Method::POST, PREVIEW, &admin, Some(body.clone()))
            .await
            .unwrap();
        assert_eq!(result.status, StatusCode::UNPROCESSABLE_ENTITY);
    }
    body["matches"] = json!([cards[1].id, cards[0].id]);
    let ok = call(&state, Method::POST, PREVIEW, &admin, Some(body.clone()))
        .await
        .unwrap();
    assert_eq!(ok.body["status"], "ready");
    body["sources"][0]["name"] = json!("Other");
    let changed = call(&state, Method::POST, PREVIEW, &admin, Some(body))
        .await
        .unwrap();
    assert_eq!(changed.status, StatusCode::CONFLICT);
}

#[tokio::test]
async fn cards_cannot_be_paired_across_tabs_or_with_text() {
    let (_dir, state) = test_support::state().await.unwrap();
    let id = board(&state.pool).await;
    tabs::add(&state.pool, id, "Extra", Some("Start"))
        .await
        .unwrap();
    let (_, admin) = signed_in(&state.pool, "admin@example.org", Role::Admin, 3600)
        .await
        .unwrap();
    let mut input = remote();
    input["tabs"] = json!([{"id":10,"name":"Start"},{"id":20,"name":"Extra"}]);
    input["dashcards"][0]["dashboard_tab_id"] = json!(10);
    let cards = read(&state.pool, id).await.unwrap().cards;
    for other in [
        json!({"card_id":19,"card":{"name":"Other"},"dashboard_tab_id":20}),
        json!({"dashboard_tab_id":10,"visualization_settings":{"text":"Note","virtual_card":{"display":"text"}}}),
    ] {
        let mut source = other;
        source.as_object_mut().unwrap().extend([
            ("col".into(), json!(0)),
            ("row".into(), json!(0)),
            ("size_x".into(), json!(12)),
            ("size_y".into(), json!(3)),
        ]);
        input["dashcards"][1] = source;
        let review = matching::review(
            read(&state.pool, id).await.unwrap(),
            serde_json::from_value(input.clone()).unwrap(),
        )
        .unwrap();
        let mut body = pairing(&serde_json::to_value(review).unwrap());
        body["matches"] = json!([cards[0].id, cards[1].id]);
        let result = call(&state, Method::POST, PREVIEW, &admin, Some(body))
            .await
            .unwrap();
        assert_eq!(result.status, StatusCode::UNPROCESSABLE_ENTITY);
    }
}
