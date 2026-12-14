use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use serde_json::{Value, json};
use sqlx::SqlitePool;

use super::super::{Review, Status, matching, read};
use crate::test_support::{self, call, fixtures, signed_in};

const PATH: &str = "/api/v1/admin/metabase-layouts";

async fn create(pool: &SqlitePool, second: bool) -> i64 {
    let folder = fixtures::folder(pool, "Main", 0).await;
    let project = fixtures::project(pool, "demo", true).await;
    let id = fixtures::dashboard(pool, folder.id, "Cities").await.id;
    fixtures::widget(pool, id, project.id, "Alpha", 0).await;
    if second {
        fixtures::widget(pool, id, project.id, "Local", 1).await;
    }
    id
}

fn source(name: &str, col: i64) -> Value {
    json!({"id":900,"name":"Cities","dashcards":[
        {"card_id":800,"card":{"name":name},"col":col,"row":0,"size_x":12,"size_y":3},
        {"card_id":801,"card":{"name":"Extra"},"col":0,"row":0,"size_x":12,"size_y":3}
    ]})
}

#[tokio::test]
async fn preview_and_apply_skip_extra_source_cards_without_creating_them() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let id = create(pool, false).await;
    let (_, admin) = signed_in(pool, "a@example.org", Role::Admin, 3600)
        .await
        .unwrap();
    let url = format!("{PATH}/file");
    let body = json!({"dashboards":[source(" Alpha ",12)]});
    let result = call(&state, Method::POST, &url, &admin, Some(body.clone()))
        .await
        .unwrap();
    let item = &result.body["items"][0];
    assert_eq!(item["status"], "ready");
    assert_eq!(
        item["coverage"],
        json!({
            "matched":1,"source_only":[{"tab_id":null,"name":"Extra"}],"local_only":[]
        })
    );
    let cards = read(pool, id).await.unwrap().cards;
    assert!(cards[0].grid_col.is_none());
    let widgets = item["plan"]["tabs"][0]["widgets"].as_array().unwrap();
    assert_eq!(widgets.len(), 1);
    assert_eq!(widgets[0]["id"], cards[0].id);
    let plans = json!({"boards":[item["plan"]]});
    let saved = call(&state, Method::PUT, PATH, &admin, Some(plans))
        .await
        .unwrap();
    assert_eq!(saved.status, StatusCode::NO_CONTENT);
    let cards = read(pool, id).await.unwrap().cards;
    assert_eq!(cards.len(), 1);
    assert_eq!(cards[0].grid_col, Some(13));
    let again = call(&state, Method::POST, &url, &admin, Some(body))
        .await
        .unwrap();
    let next = &again.body["items"][0];
    assert_eq!(next["status"], "unchanged");
    assert_eq!(next["coverage"], item["coverage"]);
    assert!(next["plan"].is_null());
}

async fn review(pool: &SqlitePool, id: i64, input: Value) -> Review {
    let mut board = read(pool, id).await.unwrap();
    let local = &mut board.cards[1];
    local.grid_col = Some(1);
    local.grid_row = Some(1);
    local.width = 12;
    local.height = 2;
    matching::review(board, serde_json::from_value(input).unwrap()).unwrap()
}

#[tokio::test]
async fn a_fixed_local_card_keeps_its_rectangle_and_blocks_overlap() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let id = create(pool, true).await;
    let item = review(pool, id, source("Alpha", 12)).await;
    assert_eq!(item.status, Status::Ready);
    assert_eq!(item.coverage.local_only[0].name.as_deref(), Some("Local"));
    let widgets = &item.plan.unwrap().tabs[0].widgets;
    assert_eq!(widgets.len(), 2);
    let first = widgets[0];
    assert_eq!(first.id, read(pool, id).await.unwrap().cards[1].id);
    assert_eq!(
        (first.col, first.row, first.width, first.height),
        (1, 1, 12, 2)
    );
    let blocked = review(pool, id, source("Alpha", 0)).await;
    assert_eq!(blocked.status, Status::Collision);
    assert!(blocked.plan.is_none());
}

#[tokio::test]
async fn zero_matches_and_duplicate_sources_never_select_a_plan() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let id = create(pool, true).await;
    let none = review(pool, id, source("Other", 12)).await;
    assert_eq!(none.status, Status::Cards);
    assert_eq!(none.coverage.omitted(), 4);
    assert!(none.plan.is_none());
    let mut duplicate = source("Alpha", 12);
    duplicate["dashcards"][1]["card"]["name"] = json!("Alpha");
    let ambiguous = review(pool, id, duplicate).await;
    assert_eq!(ambiguous.status, Status::Ambiguous);
    assert!(ambiguous.plan.is_none());
}
