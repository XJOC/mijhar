use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::tabs;
use serde_json::{Value, json};

use super::*;
use crate::test_support::{self, call, fixtures, signed_in};

const PATH: &str = "/api/v1/admin/metabase-layouts";

fn remote(name: &str) -> Value {
    json!({"name":name, "id":72, "dashcards":[
        {"card_id":1,"card":{"name":"A"},"row":0,"col":12,"size_x":12,"size_y":6},
        {"card_id":2,"card":{"name":"B"},"row":0,"col":0,"size_x":12,"size_y":3}
    ]})
}

async fn create(pool: &SqlitePool, title: &str) -> i64 {
    let folder = fixtures::folder(pool, title, 0).await;
    let project = fixtures::project(pool, title, true).await;
    let id = fixtures::dashboard(pool, folder.id, title).await.id;
    fixtures::widget(pool, id, project.id, "A", 0).await;
    fixtures::widget(pool, id, project.id, "B", 1).await;
    id
}

async fn review(pool: &SqlitePool, id: i64, board: Value) -> Review {
    matching::review(
        read(pool, id).await.unwrap(),
        serde_json::from_value(board).unwrap(),
    )
    .unwrap()
}

#[test]
fn bulk_requires_unique_names_on_both_sides() {
    let local = [" A", "B", "C", "B ", "D"]
        .into_iter()
        .enumerate()
        .map(|(i, s)| (i as i64, s.to_owned()))
        .collect();
    let remote = [
        (1, "A".into()),
        (2, "B".into()),
        (3, " C ".into()),
        (4, "C".into()),
    ];
    let targets: Vec<_> = matching::pair(local, &remote)
        .into_iter()
        .map(|(_, _, target)| target)
        .collect();
    assert_eq!(
        targets,
        [
            Ok(1),
            Err(Status::Ambiguous),
            Err(Status::Ambiguous),
            Err(Status::Ambiguous),
            Err(Status::Missing)
        ]
    );
}

#[tokio::test]
async fn batch_saves_both_and_a_second_preview_is_unchanged() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, admin) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let mut boards = vec![];
    for title in ["Sales", "Costs"] {
        let id = create(pool, title).await;
        let item = review(pool, id, remote(title)).await;
        assert_eq!(item.status, Status::Ready);
        let before = read(pool, id).await.unwrap();
        assert!(before.cards.iter().all(|c| c.grid_col.is_none()));
        let plan = item.plan.unwrap();
        assert_eq!(plan.tabs[0].widgets[0].id, before.cards[1].id);
        assert_eq!(plan.tabs[0].widgets[1].col, 13);
        assert_eq!(plan.tabs[0].widgets[1].height, 2);
        boards.push(plan);
    }
    let sent = call(
        &state,
        Method::PUT,
        PATH,
        &admin,
        Some(json!({"boards":boards})),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    for plan in boards {
        let after = read(pool, plan.id).await.unwrap();
        assert_eq!(after.cards[0].position, 1);
        assert_eq!(after.cards[1].grid_col, Some(1));
        assert_eq!(
            review(pool, plan.id, remote(&after.title)).await.status,
            Status::Unchanged
        );
    }
}

#[tokio::test]
async fn a_late_edit_or_altered_plan_rolls_back_the_whole_batch() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, admin) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let a = create(pool, "First").await;
    let b = create(pool, "Second").await;
    let first = review(pool, a, remote("First")).await.plan.unwrap();
    let second = review(pool, b, remote("Second")).await.plan.unwrap();
    let body = json!({"boards":[first,second]});
    let mut altered = body.clone();
    altered["boards"][1]["tabs"][0]["widgets"][0]["width"] = json!(6);
    let sent = call(&state, Method::PUT, PATH, &admin, Some(altered))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CONFLICT);
    assert!(read(pool, a).await.unwrap().cards[0].grid_col.is_none());
    sqlx::query("UPDATE widgets SET width = 9 WHERE dashboard_id = ?")
        .bind(b)
        .execute(pool)
        .await
        .unwrap();
    let sent = call(&state, Method::PUT, PATH, &admin, Some(body))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CONFLICT);
    assert!(read(pool, a).await.unwrap().cards[0].grid_col.is_none());
    assert_eq!(read(pool, b).await.unwrap().cards[0].width, 9);
}

#[tokio::test]
async fn refuses_partial_overlapping_and_out_of_bounds_layouts() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let id = create(pool, "Board").await;
    for (key, value) in [("col", 2), ("col", i64::MAX), ("row", -1), ("size_y", 0)] {
        let mut board = remote("Board");
        board["dashcards"][0][key] = json!(value);
        assert_eq!(review(pool, id, board).await.status, Status::Unsupported);
    }
    let mut board = remote("Board");
    board["dashcards"][0]["card"]["name"] = json!("B");
    assert!(review(pool, id, board).await.plan.is_none());
    let mut board = remote("Board");
    board["dashcards"].as_array_mut().unwrap().pop();
    assert_eq!(review(pool, id, board).await.status, Status::Cards);
    let mut board = remote("Board");
    board["dashcards"][1]["row"] = json!(6);
    board["dashcards"][1]["col"] = json!(12);
    assert_eq!(
        review(pool, id, board).await.plan.unwrap().tabs[0].widgets[1].row,
        3
    );
}

#[tokio::test]
async fn tabs_are_matched_by_name_and_not_remote_id_or_order() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let id = create(pool, "Board").await;
    let extra = tabs::add(pool, id, "Extra", Some("Start")).await.unwrap();
    let mut board = remote("Board");
    assert_eq!(review(pool, id, board.clone()).await.status, Status::Tabs);
    board["tabs"] = json!([{"id":88,"name":"Extra"},{"id":99,"name":"Start"}]);
    for card in board["dashcards"].as_array_mut().unwrap() {
        card["dashboard_tab_id"] = json!(99);
    }
    let plan = review(pool, id, board.clone()).await.plan.unwrap();
    assert_eq!(plan.tabs.len(), 1);
    assert_ne!(plan.tabs[0].tab_id, Some(extra.id));
    assert_eq!(
        plan.tabs[0].tab_id,
        read(pool, id).await.unwrap().cards[0].tab_id
    );
    board["dashcards"][1]["dashboard_tab_id"] = json!(88);
    assert_eq!(review(pool, id, board).await.status, Status::Cards);
}

#[tokio::test]
async fn invalid_sources_never_echo_the_key_or_make_a_request() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, admin) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let url = format!("{PATH}/preview");
    let body = json!({"api_key":"mb_sample","url":"http://example.org"});
    let sent = call(&state, Method::POST, &url, &admin, Some(body))
        .await
        .unwrap();
    assert_eq!(sent.body, json!({"error":"input"}));
}

#[tokio::test]
async fn a_repeated_name_needs_a_unique_chart_type_on_both_sides() {
    let (_dir, state) = test_support::state().await.unwrap();
    let id = create(&state.pool, "Sales").await;
    let mut board = read(&state.pool, id).await.unwrap();
    board.cards[1].title = "A".to_owned();
    let mut source = remote("Sales");
    source["dashcards"][1]["card"] = json!({"name":"A", "display":"scalar"});
    source["dashcards"][0]["card"]["display"] = json!("table");
    let check =
        |board, value| matching::review(board, serde_json::from_value(value).unwrap()).unwrap();
    assert_eq!(check(board, source.clone()).status, Status::Ambiguous);
    let mut board = read(&state.pool, id).await.unwrap();
    board.cards[1].title = "A".to_owned();
    board.cards[1].chart_type = bi_store::models::ChartType::Kpi;
    let expected = board.cards[1].id;
    let plan = check(board, source).plan.unwrap();
    assert_eq!(plan.tabs[0].widgets[0].id, expected);
}

#[tokio::test]
async fn file_preview_uses_no_key_and_applies_all_matching_boards_once_selected() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, admin) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let first = create(pool, "First").await;
    let second = create(pool, "Second").await;
    create(pool, "Unrelated").await;
    let url = format!("{PATH}/file");
    let mut other = remote("Second");
    other["id"] = json!(73);
    let mut input = json!({"dashboards":[remote("First"),other]});
    let result = call(&state, Method::POST, &url, &admin, Some(input.clone()))
        .await
        .unwrap();
    assert_eq!(result.status, StatusCode::OK);
    let items = result.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 3);
    assert_eq!(items[2]["status"], "missing");
    assert!(read(pool, first).await.unwrap().cards[0].grid_row.is_none());
    input["dashboard_id"] = json!(second);
    let single = call(&state, Method::POST, &url, &admin, Some(input))
        .await
        .unwrap();
    assert_eq!(single.body["items"], json!([items[1]]));
    let body = json!({"boards":[items[0]["plan"],items[1]["plan"]]});
    let result = call(&state, Method::PUT, PATH, &admin, Some(body))
        .await
        .unwrap();
    assert_eq!(result.status, StatusCode::NO_CONTENT);
    for id in [first, second] {
        assert_eq!(read(pool, id).await.unwrap().cards[0].grid_col, Some(13));
    }
}

#[tokio::test]
async fn file_preview_rejects_invalid_empty_archived_and_duplicate_boards() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, admin) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let url = format!("{PATH}/file");
    let mut archived = remote("A");
    archived["archived"] = json!(true);
    for boards in [
        json!([]),
        json!([{}]),
        json!([archived]),
        json!([remote("A"), remote("B")]),
    ] {
        let result = call(
            &state,
            Method::POST,
            &url,
            &admin,
            Some(json!({"dashboards":boards})),
        )
        .await
        .unwrap();
        assert_eq!(result.status, StatusCode::UNPROCESSABLE_ENTITY);
    }
}

#[path = "field_tests.rs"]
mod field_tests;
