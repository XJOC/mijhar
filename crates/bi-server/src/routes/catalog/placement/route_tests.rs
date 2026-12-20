use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::widgets;
use serde_json::{Value, json};

use super::*;
use crate::test_support::{self, Sent, call, fixtures, locks as pins, roles, signed_in};

#[tokio::test]
async fn an_empty_query_cannot_become_an_ordinary_card_when_its_reference_is_missing() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let project = fixtures::project(pool, "sales", true).await;
    let folder = fixtures::folder(pool, "Sales", 0).await;
    let board = fixtures::dashboard(pool, folder.id, "Daily").await;
    let plain = fixtures::widget(pool, board.id, project.id, "Other", 0).await;
    assert!(!is_metric(pool, &plain).await.unwrap());

    let draft: NewPlacement = serde_json::from_value(request(board.id)).unwrap();
    let input = card_input(&draft, project.id, "riyal", 1).unwrap();
    let orphan = widgets::create(pool, board.id, &input).await.unwrap();
    assert!(matches!(
        is_metric(pool, &orphan).await,
        Err(AppError::Conflict)
    ));
}

fn request(board: i64) -> Value {
    json!({
        "metric_id": 1, "revision": 1, "dashboard_id": board,
        "title": "Net sales", "bindings": {}
    })
}

async fn post(state: &AppState, cookie: &str, body: Value) -> Sent {
    call(
        state,
        Method::POST,
        "/api/v1/catalog/place",
        cookie,
        Some(body),
    )
    .await
    .unwrap()
}

#[tokio::test]
async fn public_links_and_even_paused_jobs_block_placement_for_admins() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Sales", 0).await;
    let project = fixtures::project(pool, "sales", true).await;
    for channel in ["link", "schedule", "alert"] {
        let board = fixtures::dashboard(pool, folder.id, channel).await;
        let widget = fixtures::widget(pool, board.id, project.id, "Other", 0).await;
        match channel {
            "link" => pins::public_link(pool, board.id, admin.id).await,
            "schedule" => pins::schedule_on(pool, board.id, admin.id).await,
            _ => pins::alert_on(pool, widget.id, admin.id).await,
        }
        let denied = post(&state, &cookie, request(board.id)).await;
        assert_eq!(denied.status, StatusCode::FORBIDDEN);
        assert_eq!(denied.body, json!({"code":"edit_locked"}));
        assert_eq!(widgets::list(pool, board.id).await.unwrap(), [widget]);
    }
}

#[tokio::test]
async fn a_build_grant_elsewhere_does_not_reveal_a_board_lock_or_authorize_placement() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin, _) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let first = fixtures::folder(pool, "Sales", 0).await;
    let second = fixtures::folder(pool, "Other", 1).await;
    let board = fixtures::dashboard(pool, second.id, "Daily").await;
    pins::public_link(pool, board.id, admin.id).await;
    let role = roles::role(pool, "Author", &[(first.id, true), (second.id, false)], &[]).await;
    let (_, cookie) = roles::holder(pool, "author@example.test", role).await;
    let denied = post(&state, &cookie, request(board.id)).await;
    assert_eq!(denied.body, json!({"code":"forbidden"}));
}

#[test]
fn placement_has_no_free_query_or_display_inputs() {
    for field in [
        "sql_query",
        "rows_sql",
        "builder",
        "question_id",
        "visual_config",
        "project_id",
    ] {
        let mut body = request(1);
        body[field] = json!("untrusted");
        assert!(serde_json::from_value::<NewPlacement>(body).is_err());
    }
    let mut body = request(1);
    body["bindings"]["sql"] = json!("untrusted");
    assert!(serde_json::from_value::<NewPlacement>(body).is_err());
}

#[test]
fn the_title_is_bounded_and_only_riyals_get_a_currency_symbol() {
    let mut draft: NewPlacement = serde_json::from_value(request(1)).unwrap();
    for invalid in ["", "   ", "About\nSales", " Net", &"a".repeat(121)] {
        draft.title = invalid.to_owned();
        assert!(validate(&draft).is_err());
    }
    draft.title = "n".repeat(120);
    assert!(validate(&draft).is_ok());
    let config = visual("halala").unwrap();
    assert_eq!(config.y, ["net_sales"]);
    assert!(config.money.is_empty());
    assert_eq!(config.click, Some(Click::Off));
    assert_eq!(visual("riyal").unwrap().money, ["net_sales"]);
    assert!(visual("other").is_err());
}

#[tokio::test]
async fn a_placement_rejects_query_parameters_and_an_unauthorized_writer() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, admin) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (reader, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Sales", 0).await;
    let board = fixtures::dashboard(pool, folder.id, "Daily").await;
    fixtures::grant_folder(pool, reader.id, folder.id).await;
    let denied = post(&state, &cookie, request(board.id)).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    let unexpected = call(
        &state,
        Method::POST,
        "/api/v1/catalog/place?sql_query=untrusted",
        &admin,
        Some(request(board.id)),
    )
    .await
    .unwrap();
    assert_eq!(unexpected.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(widgets::list(pool, board.id).await.unwrap().is_empty());
}
