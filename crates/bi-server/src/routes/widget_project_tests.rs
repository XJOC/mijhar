//! A dashboard whose widgets read from more than one database: what the
//! dashboard and the admin routes answer, who may run which widget, and
//! whose limits, pool, cache entries and log rows a run uses.

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::widgets;
use serde_json::{Value, json};
use sqlx::SqlitePool;

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

/// A dashboard in folder "A", and two databases. Widget `home` reads from
/// alpha, `away` from beta.
struct Board {
    folder: i64,
    alpha: i64,
    beta: i64,
    dashboard: i64,
    home: i64,
    away: i64,
}

async fn board(pool: &SqlitePool, beta_active: bool) -> Board {
    let alpha = fixtures::project(pool, "alpha", true).await;
    let beta = fixtures::project(pool, "beta", beta_active).await;
    let folder = fixtures::folder(pool, "A", 0).await;
    let dashboard = fixtures::dashboard(pool, folder.id, "Mixed").await;
    let home = fixtures::sql_widget(pool, dashboard.id, alpha.id, "SELECT 1").await;
    let away = fixtures::sql_widget(pool, dashboard.id, beta.id, "SELECT 2").await;
    Board {
        folder: folder.id,
        alpha: alpha.id,
        beta: beta.id,
        dashboard: dashboard.id,
        home: home.id,
        away: away.id,
    }
}

async fn post(state: &AppState, cookie: &str, uri: &str, body: Value) -> Sent {
    call(state, Method::POST, uri, cookie, Some(body))
        .await
        .unwrap()
}

async fn run(state: &AppState, cookie: &str, widget: i64) -> Sent {
    let uri = format!("/api/v1/widgets/{widget}/run");
    post(state, cookie, &uri, json!({ "filters": {} })).await
}

/// The (project, widget) of every `query_logs` row, oldest first.
async fn logged(pool: &SqlitePool) -> Vec<(i64, Option<i64>)> {
    let logs = fixtures::query_logs(pool).await;
    logs.iter()
        .map(|log| (log.project_id, log.widget_id))
        .collect()
}

// Neither project has its URL set, so a run that passes every check reaches
// the engine and answers `source_not_configured`.
const REACHED_THE_ENGINE: StatusCode = StatusCode::SERVICE_UNAVAILABLE;

#[tokio::test]
async fn whoever_sees_the_board_runs_its_cards_of_every_database() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let board = board(pool, true).await;
    fixtures::grant_folder(pool, viewer.id, board.folder).await;

    let sent = run(&state, &cookie, board.home).await;
    assert_eq!(sent.status, REACHED_THE_ENGINE);
    // No grant on the database: the board is the permission.
    let sent = run(&state, &cookie, board.away).await;
    assert_eq!(sent.status, REACHED_THE_ENGINE);
    assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
    assert_eq!(
        logged(pool).await,
        [
            (board.alpha, Some(board.home)),
            (board.beta, Some(board.away))
        ]
    );
}

#[tokio::test]
async fn a_grant_on_a_database_does_not_open_a_board() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let board = board(pool, true).await;
    fixtures::grant_database(pool, viewer.id, board.beta).await;
    let sent = run(&state, &cookie, board.away).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert_eq!(sent.body, json!({ "code": "forbidden" }));
    let export = format!("/api/v1/widgets/{}/export.csv", board.away);
    let sent = post(&state, &cookie, &export, json!({ "filters": {} })).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert!(logged(pool).await.is_empty());
}

#[tokio::test]
async fn an_admin_runs_both_and_each_run_is_logged_with_its_project() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_admin, cookie) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let board = board(pool, true).await;
    for widget in [board.home, board.away] {
        let sent = run(&state, &cookie, widget).await;
        assert_eq!(sent.status, REACHED_THE_ENGINE);
    }
    assert_eq!(
        logged(pool).await,
        [
            (board.alpha, Some(board.home)),
            (board.beta, Some(board.away))
        ]
    );
}

#[tokio::test]
async fn a_database_that_is_off_stops_its_cards_alone() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, viewer_cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_admin, admin_cookie) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let board = board(pool, false).await;
    fixtures::grant_folder(pool, viewer.id, board.folder).await;

    for cookie in [&viewer_cookie, &admin_cookie] {
        let sent = run(&state, cookie, board.away).await;
        assert_eq!(sent.status, StatusCode::CONFLICT);
        assert_eq!(sent.body, json!({ "code": "project_inactive" }));
    }
    assert!(logged(pool).await.is_empty());

    let sent = run(&state, &viewer_cookie, board.home).await;
    assert_eq!(sent.status, REACHED_THE_ENGINE);
}

#[tokio::test]
async fn the_dashboard_names_the_database_each_widget_reads_from() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let board = board(pool, true).await;
    fixtures::grant_folder(pool, viewer.id, board.folder).await;
    let uri = format!("/api/v1/dashboards/{}", board.dashboard);
    let sent = call(&state, Method::GET, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    let mut projects: Vec<_> = sent.body["widgets"]
        .as_array()
        .unwrap()
        .iter()
        .map(|widget| (widget["id"].clone(), widget["project_id"].clone()))
        .collect();
    projects.sort_by_key(|(id, _)| id.as_i64());
    assert_eq!(
        projects,
        [
            (json!(board.home), json!(board.alpha)),
            (json!(board.away), json!(board.beta))
        ]
    );
}

const ADMIN_WIDGETS: &str = "/api/v1/admin/widgets";

fn widget_fields() -> Value {
    json!({
        "title": "Total", "chart_type": "table", "sql_query": "SELECT 1",
        "visual_config": { "x": null, "y": [] }, "position": 0, "width": 2, "height": 2
    })
}

#[tokio::test]
async fn saving_a_query_card_takes_its_database_and_a_text_card_none() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_admin, cookie) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let board = board(pool, true).await;
    let put_uri = format!("{ADMIN_WIDGETS}/{}", board.home);
    // Missing and `null` name no database, which a query card must.
    for sent_database in [None, Some(Value::Null)] {
        let mut fields = widget_fields();
        if let Some(database) = &sent_database {
            fields["project_id"] = database.clone();
        }
        let mut new = fields.clone();
        new["dashboard_id"] = json!(board.dashboard);
        for (method, uri, body) in [
            (Method::POST, ADMIN_WIDGETS, new),
            (Method::PUT, put_uri.as_str(), fields),
        ] {
            let sent = call(&state, method.clone(), uri, &cookie, Some(body))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{method}");
            assert_eq!(sent.body, json!({ "code": "invalid_input" }));
        }
    }
    let mut fields = widget_fields();
    fields["project_id"] = json!(board.beta);
    let sent = call(&state, Method::PUT, &put_uri, &cookie, Some(fields))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["project_id"], json!(board.beta));
    let found = widgets::get(pool, board.home).await.unwrap();
    assert_eq!(found.widget.project_id, Some(board.beta));

    let mut text = widget_fields();
    text["chart_type"] = json!("text");
    text["title"] = json!("");
    text["sql_query"] = json!("");
    text["body"] = json!("note");
    text["dashboard_id"] = json!(board.dashboard);
    let sent = post(&state, &cookie, ADMIN_WIDGETS, text.clone()).await;
    assert_eq!(sent.status, StatusCode::CREATED);
    assert_eq!(sent.body["project_id"], Value::Null);
    text["project_id"] = json!(board.alpha);
    let sent = post(&state, &cookie, ADMIN_WIDGETS, text).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn a_widget_on_a_missing_database_is_invalid_and_nothing_is_saved() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_admin, cookie) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let board = board(pool, true).await;
    let put_uri = format!("{ADMIN_WIDGETS}/{}", board.away);
    for project in [json!(999), json!("beta"), json!(1.5)] {
        let mut fields = widget_fields();
        fields["project_id"] = project.clone();
        let mut new = fields.clone();
        new["dashboard_id"] = json!(board.dashboard);
        for (method, uri, body) in [
            (Method::POST, ADMIN_WIDGETS, new),
            (Method::PUT, put_uri.as_str(), fields),
        ] {
            let sent = call(&state, method.clone(), uri, &cookie, Some(body))
                .await
                .unwrap();
            assert_eq!(
                sent.status,
                StatusCode::UNPROCESSABLE_ENTITY,
                "{method} {project}"
            );
            assert_eq!(sent.body, json!({ "code": "invalid_input" }));
        }
    }
    let stored = widgets::list(pool, board.dashboard).await.unwrap();
    assert_eq!(stored.len(), 2);
    let away = widgets::get(pool, board.away).await.unwrap();
    assert_eq!(away.widget.project_id, Some(board.beta));
}

#[tokio::test]
async fn a_database_cards_read_from_is_not_deleted() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_admin, cookie) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let board = board(pool, true).await;
    let uri = format!("/api/v1/admin/projects/{}", board.beta);
    let sent = call(&state, Method::DELETE, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CONFLICT);
    assert_eq!(sent.body, json!({ "code": "not_empty" }));

    let widget = format!("{ADMIN_WIDGETS}/{}", board.away);
    let sent = call(&state, Method::DELETE, &widget, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    let sent = call(&state, Method::DELETE, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
}

#[cfg(feature = "live-db")]
mod live;
