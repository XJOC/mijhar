//! What the tree gives the browse pages: counts, update times, the user's
//! favorites and the outline of each dashboard, for a fixed number of queries.

use axum::http::{Method, StatusCode};
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Role};
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::favorites;
use bi_store::repos::tabs;
use bi_store::repos::widgets::{self, WidgetInput};
use serde_json::{Value, json};
use sqlx::SqlitePool;
use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};

use crate::log_capture::Capture;
use crate::state::AppState;
use crate::test_support::{self, call, fixtures, signed_in};

const URI: &str = "/api/v1/workspace/tree";

fn card(chart_type: ChartType, position: i64, width: i64, height: i64) -> WidgetInput {
    let text = chart_type.is_text();
    WidgetInput {
        builder: None,
        tab_id: None,
        title: "card".to_owned(),
        chart_type,
        sql_query: if text {
            String::new()
        } else {
            "SELECT 1".to_owned()
        },
        body: text.then(|| "note".to_owned()),
        visual_config: VisualConfig::default(),
        position,
        width,
        height,
        project_id: None,
        rows_sql: None,
    }
}

async fn board(pool: &SqlitePool, folder: i64, title: &str, cards: &[WidgetInput]) -> i64 {
    let input = DashboardInput {
        title: title.to_owned(),
        description: String::new(),
        filters: Vec::new(),
    };
    let dashboard = dashboards::create(pool, folder, &input).await.unwrap();
    for card in cards {
        widgets::create(pool, dashboard.id, card).await.unwrap();
    }
    dashboard.id
}

async fn first_dashboard(state: &AppState, cookie: &str) -> Value {
    let sent = call(state, Method::GET, URI, cookie, None).await.unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    sent.body["projects"][0]["dashboards"][0].clone()
}

#[tokio::test]
async fn a_dashboard_carries_its_count_time_favorite_and_outline() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let cards = [
        card(ChartType::Heading, 0, 4, 1),
        card(ChartType::Kpi, 1, 1, 1),
        card(ChartType::Line, 2, 3, 2),
        card(ChartType::Text, 3, 2, 2),
    ];
    let id = board(&state.pool, folder.id, "Revenue", &cards).await;
    sqlx::query("UPDATE dashboards SET updated_at = '2026-12-09 10:00:00' WHERE id = ?")
        .bind(id)
        .execute(&state.pool)
        .await
        .unwrap();

    let shown = first_dashboard(&state, &cookie).await;
    assert_eq!(
        shown,
        json!({
            "id": id, "title": "Revenue", "card_count": 2,
            "updated_at": "2026-12-09 10:00:00", "favorite": false,
            "outline": [[4, 1, "heading"], [1, 1, "kpi"], [3, 2, "line"], [2, 2, "text"]]
        })
    );

    favorites::add(&state.pool, me.id, id).await.unwrap();
    assert_eq!(
        first_dashboard(&state, &cookie).await["favorite"],
        json!(true)
    );
}

#[tokio::test]
async fn the_favorite_flag_is_the_current_users_own() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (admin, admin_cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (_other, other_cookie) = signed_in(&state.pool, "b@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let id = board(&state.pool, folder.id, "Revenue", &[]).await;
    favorites::add(&state.pool, admin.id, id).await.unwrap();

    let mine = first_dashboard(&state, &admin_cookie).await;
    let theirs = first_dashboard(&state, &other_cookie).await;
    assert_eq!(
        (&mine["favorite"], &theirs["favorite"]),
        (&json!(true), &json!(false))
    );
    // No cards: a count of zero and an empty outline, not missing fields.
    assert_eq!(mine["card_count"], json!(0));
    assert_eq!(mine["outline"], json!([]));
}

#[tokio::test]
async fn the_outline_stops_at_twelve_cards_and_with_tabs_holds_the_first_tab() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let many: Vec<_> = (0..15).map(|n| card(ChartType::Bar, n, 2, 2)).collect();
    let big = board(&state.pool, folder.id, "A big", &many).await;
    let tabbed = board(
        &state.pool,
        folder.id,
        "B tabs",
        &[card(ChartType::Kpi, 0, 1, 1)],
    )
    .await;
    tabs::add(&state.pool, tabbed, "Second", Some("First"))
        .await
        .unwrap();
    let second: i64 = sqlx::query_scalar("SELECT id FROM dashboard_tabs WHERE name = 'Second'")
        .fetch_one(&state.pool)
        .await
        .unwrap();
    let placed = WidgetInput {
        tab_id: Some(second),
        ..card(ChartType::Pie, 0, 2, 2)
    };
    widgets::create(&state.pool, tabbed, &placed).await.unwrap();

    let sent = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
    let boards = &sent.body["projects"][0]["dashboards"];
    assert_eq!(boards[0]["id"], json!(big));
    assert_eq!(boards[0]["outline"].as_array().unwrap().len(), 12);
    assert_eq!(boards[0]["card_count"], json!(15));
    assert_eq!(boards[1]["id"], json!(tabbed));
    assert_eq!(boards[1]["outline"], json!([[1, 1, "kpi"]]));
    assert_eq!(boards[1]["card_count"], json!(2));
}

const COUNTED: &str = "tree-count";

/// A state on a pool of its own over the same file, whose `sqlx` worker
/// threads are named so that only its statements are counted.
async fn counting(state: &AppState) -> AppState {
    let options = SqliteConnectOptions::new()
        .filename(&state.config.database_path)
        .foreign_keys(true)
        .thread_name(|id| format!("{COUNTED}-{id}"));
    let pool = SqlitePoolOptions::new()
        .max_connections(2)
        .connect_with(options)
        .await
        .unwrap();
    AppState {
        pool,
        ..state.clone()
    }
}

/// The statements one tree request ran, counted from what `sqlx` logs.
async fn queries_of_a_tree_request(state: &AppState, cookie: &str) -> usize {
    let (capture, _guard) = Capture::start_for_threads(COUNTED);
    let sent = call(state, Method::GET, URI, cookie, None).await.unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    capture.text().matches("sqlx::query").count()
}

#[tokio::test]
async fn the_number_of_queries_does_not_grow_with_the_folders_or_dashboards() {
    let (_dir, state) = test_support::state().await.unwrap();
    // A viewer, so that grants and inheritance are on the path measured.
    let (me, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let project = fixtures::folder(&state.pool, "alpha", 0).await;
    fixtures::grant_folder(&state.pool, me.id, project.id).await;
    let cards = [card(ChartType::Kpi, 0, 1, 1), card(ChartType::Bar, 1, 2, 2)];
    for n in 0..5 {
        board(&state.pool, project.id, &format!("D{n}"), &cards).await;
    }
    let counted = counting(&state).await;
    // The first request on a new pool also opens connections.
    queries_of_a_tree_request(&counted, &cookie).await;
    let few = queries_of_a_tree_request(&counted, &cookie).await;
    assert!(few > 0, "the capture saw no statement");

    for n in 5..50 {
        let id = board(&state.pool, project.id, &format!("D{n}"), &cards).await;
        favorites::add(&state.pool, me.id, id).await.unwrap();
    }
    // A chain six deep, and thirty folders beside it, each with a dashboard.
    let mut inner = project.id;
    for n in 0..6 {
        inner = fixtures::subfolder(&state.pool, inner, &format!("in{n}"), 0)
            .await
            .id;
        board(&state.pool, inner, "Deep", &cards).await;
    }
    for n in 0..30 {
        let side = fixtures::subfolder(&state.pool, project.id, &format!("side{n}"), 1).await;
        board(&state.pool, side.id, "Side", &cards).await;
    }
    let many = queries_of_a_tree_request(&counted, &cookie).await;
    assert_eq!(many, few);

    let sent = call(&counted, Method::GET, URI, &cookie, None)
        .await
        .unwrap();
    let alpha = &sent.body["projects"][0];
    assert_eq!(alpha["dashboards"].as_array().unwrap().len(), 50);
    assert_eq!(alpha["folders"].as_array().unwrap().len(), 31);
}
