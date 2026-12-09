//! The Excel export routes up to the point where a project database answers;
//! what a workbook holds when cards succeed needs a live database
//! (`live_tests.rs`).

use std::path::PathBuf;

use axum::http::{Method, StatusCode};
use bi_store::models::{ChartType, ProjectPermission, Role};
use bi_store::repos::widgets::{self, WidgetInput};
use bi_store::repos::{permissions, tabs};
use serde_json::{Value, json};
use sqlx::SqlitePool;
use tempfile::TempDir;

use crate::query::exports::Exports;
use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

/// A state whose exports are made in a folder of its own, so a test can count
/// what an export leaves behind.
async fn state() -> (TempDir, AppState, PathBuf) {
    let (dir, mut state) = test_support::state().await.unwrap();
    let exports = dir.path().join("exports");
    std::fs::create_dir(&exports).unwrap();
    state.exports = Exports::new(exports.clone());
    (dir, state, exports)
}

fn leftovers(exports: &PathBuf) -> usize {
    std::fs::read_dir(exports).unwrap().count()
}

struct Board {
    project: i64,
    dashboard: i64,
    cards: Vec<i64>,
}

/// A dashboard of `count` query cards in project "alpha", whose database
/// is never set, so a card that reaches the engine fails with
/// `source_not_configured`.
async fn board(pool: &SqlitePool, count: usize) -> Board {
    let project = fixtures::project(pool, "alpha", true).await;
    let folder = fixtures::folder(pool, project.id, "A", 0).await;
    let filters = vec![fixtures::text_filter("city")];
    let dashboard = fixtures::dashboard_with_filters(pool, folder.id, filters).await;
    let mut cards = Vec::new();
    for position in 0..count {
        let widget = fixtures::widget(
            pool,
            dashboard.id,
            &format!("Card {position}"),
            position as i64,
        )
        .await;
        cards.push(widget.id);
    }
    Board {
        project: project.id,
        dashboard: dashboard.id,
        cards,
    }
}

async fn text_card(pool: &SqlitePool, dashboard: i64, chart_type: ChartType, tab: Option<i64>) {
    let input = WidgetInput {
        tab_id: tab,
        title: String::new(),
        chart_type,
        sql_query: String::new(),
        body: Some("notes".to_owned()),
        visual_config: Default::default(),
        rows_sql: None,
        builder: None,
        position: 9,
        width: if chart_type == ChartType::Heading {
            4
        } else {
            2
        },
        height: 1,
        project_id: None,
    };
    widgets::create(pool, dashboard, &input).await.unwrap();
}

async fn admin(state: &AppState) -> String {
    signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap()
        .1
}

async fn post(state: &AppState, cookie: &str, uri: &str, body: Value) -> Sent {
    call(state, Method::POST, uri, cookie, Some(body))
        .await
        .unwrap()
}

fn dashboard_uri(id: i64) -> String {
    format!("/api/v1/dashboards/{id}/export.xlsx")
}

fn scope(tab: Option<i64>) -> Value {
    json!({ "filters": {}, "tab_id": tab })
}

#[tokio::test]
async fn a_card_export_checks_the_folder_and_is_logged_as_export() {
    let (_dir, state, exports) = state().await;
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let board = board(&state.pool, 1).await;
    let uri = format!("/api/v1/widgets/{}/export.xlsx", board.cards[0]);
    let sent = post(&state, &cookie, &uri, json!({ "filters": {} })).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert!(fixtures::query_logs(&state.pool).await.is_empty());

    let perm = ProjectPermission {
        user_id: viewer.id,
        project_id: board.project,
        all_folders: true,
        can_browse_tables: false,
    };
    permissions::grant_project(&state.pool, &perm)
        .await
        .unwrap();
    let sent = post(&state, &cookie, &uri, json!({ "filters": {} })).await;
    assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
    let logs = fixtures::query_logs(&state.pool).await;
    assert_eq!((logs.len(), logs[0].source.as_str()), (1, "export"));

    let sent = post(
        &state,
        &cookie,
        &uri,
        json!({ "filters": { "nope": ["x"] } }),
    )
    .await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(leftovers(&exports), 0, "a failed export leaves no folder");
}

#[tokio::test]
async fn a_relative_date_in_a_text_filter_is_refused_by_both_exports() {
    let (_dir, state, _exports) = state().await;
    let cookie = admin(&state).await;
    let board = board(&state.pool, 1).await;
    let body = json!({ "filters": { "city": ["@day:0"] }, "tab_id": null });
    let card = format!("/api/v1/widgets/{}/export.xlsx", board.cards[0]);
    for uri in [card, dashboard_uri(board.dashboard)] {
        let sent = post(&state, &cookie, &uri, body.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{uri}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_text_card_has_nothing_to_export() {
    let (_dir, state, _exports) = state().await;
    let cookie = admin(&state).await;
    let board = board(&state.pool, 0).await;
    text_card(&state.pool, board.dashboard, ChartType::Text, None).await;
    let widgets = widgets::list(&state.pool, board.dashboard).await.unwrap();
    let uri = format!("/api/v1/widgets/{}/export.xlsx", widgets[0].id);
    let sent = post(&state, &cookie, &uri, json!({ "filters": {} })).await;
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));
}

#[tokio::test]
async fn a_dashboard_export_checks_the_folder_the_tab_and_the_filters() {
    let (_dir, state, exports) = state().await;
    let (_viewer, viewer_cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let cookie = admin(&state).await;
    let board = board(&state.pool, 2).await;
    let uri = dashboard_uri(board.dashboard);

    let sent = post(&state, &viewer_cookie, &uri, scope(None)).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);

    // A tab of no dashboard, then a filter the board does not define.
    let sent = post(&state, &cookie, &uri, scope(Some(999))).await;
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    let sent = post(
        &state,
        &cookie,
        &uri,
        json!({ "filters": { "x": ["1"] }, "tab_id": null }),
    )
    .await;
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));

    let sent = post(&state, &cookie, &dashboard_uri(999), scope(None)).await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert!(
        fixtures::query_logs(&state.pool).await.is_empty(),
        "nothing ran"
    );
    assert_eq!(leftovers(&exports), 0);
}

#[tokio::test]
async fn a_scope_without_a_query_card_is_invalid() {
    let (_dir, state, _exports) = state().await;
    let cookie = admin(&state).await;
    let board = board(&state.pool, 0).await;
    let uri = dashboard_uri(board.dashboard);
    let sent = post(&state, &cookie, &uri, scope(None)).await;
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));

    text_card(&state.pool, board.dashboard, ChartType::Heading, None).await;
    let sent = post(&state, &cookie, &uri, scope(None)).await;
    assert_eq!(
        sent.body,
        json!({ "code": "invalid_input" }),
        "text alone is not a workbook"
    );
}

#[tokio::test]
async fn when_every_card_fails_nothing_is_sent_and_nothing_is_left() {
    let (_dir, state, exports) = state().await;
    let cookie = admin(&state).await;
    let board = board(&state.pool, 2).await;
    let sent = post(
        &state,
        &cookie,
        &dashboard_uri(board.dashboard),
        scope(None),
    )
    .await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(sent.body, json!({ "code": "export_all_failed" }));
    // Each card reached the engine and was logged as an export.
    let logs = fixtures::query_logs(&state.pool).await;
    assert_eq!(logs.len(), 2);
    assert!(logs.iter().all(|log| log.source == "export"));
    assert_eq!(leftovers(&exports), 0);
    // The one place was released with the response.
    assert!(state.exports.try_take().is_ok());
}

#[tokio::test]
async fn a_second_workbook_while_one_is_made_is_refused() {
    let (_dir, state, _exports) = state().await;
    let cookie = admin(&state).await;
    let board = board(&state.pool, 1).await;
    let busy = state.exports.try_take().unwrap();
    let sent = post(
        &state,
        &cookie,
        &dashboard_uri(board.dashboard),
        scope(None),
    )
    .await;
    assert_eq!(sent.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(sent.body, json!({ "code": "export_busy" }));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
    drop(busy);
}

#[tokio::test]
async fn cards_are_chosen_tab_by_tab_and_text_cards_are_counted_out() {
    let (_dir, state, _exports) = state().await;
    let board = board(&state.pool, 3).await;
    // Cards 0 and 1 go to the first tab, card 2 to the second.
    let second = tabs::add(&state.pool, board.dashboard, "Second", Some("First"))
        .await
        .unwrap();
    let all = widgets::list(&state.pool, board.dashboard).await.unwrap();
    let mut moved = all.iter().find(|w| w.id == board.cards[0]).unwrap().clone();
    moved.tab_id = Some(second.id);
    let input = WidgetInput {
        tab_id: moved.tab_id,
        title: moved.title,
        chart_type: moved.chart_type,
        sql_query: moved.sql_query,
        body: None,
        visual_config: moved.visual_config,
        rows_sql: None,
        builder: None,
        position: moved.position,
        width: moved.width,
        height: moved.height,
        project_id: None,
    };
    widgets::update(&state.pool, moved.id, &input)
        .await
        .unwrap();
    text_card(
        &state.pool,
        board.dashboard,
        ChartType::Heading,
        Some(second.id),
    )
    .await;

    let tab_list = tabs::list(&state.pool, board.dashboard).await.unwrap();
    let all = widgets::list(&state.pool, board.dashboard).await.unwrap();
    let every = super::cards::select(&tab_list, all.clone(), None).unwrap();
    let titles: Vec<_> = every.cards.iter().map(|c| c.title.as_str()).collect();
    assert_eq!(
        titles,
        ["Card 1", "Card 2", "Card 0"],
        "first tab, then second"
    );
    assert_eq!(every.cards[0].tab.as_deref(), Some("First"));
    assert_eq!(every.left_out, 1);

    let only = super::cards::select(&tab_list, all, Some(second.id)).unwrap();
    let titles: Vec<_> = only.cards.iter().map(|c| c.title.as_str()).collect();
    assert_eq!(titles, ["Card 0"]);
    assert_eq!(only.left_out, 1);
}
