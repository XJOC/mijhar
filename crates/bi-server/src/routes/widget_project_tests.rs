//! A dashboard whose widgets read from more than one project: what the
//! dashboard and the admin routes answer, who may run which widget, and
//! whose limits, pool, cache entries and log rows a run uses.

use axum::http::{Method, StatusCode};
use bi_store::models::{ProjectPermission, Role};
use bi_store::repos::{permissions, widgets};
use serde_json::{Value, json};
use sqlx::SqlitePool;

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

/// Project "alpha" with a dashboard in its folder "A", and project "beta"
/// with no folder. Widget `home` reads from alpha, `away` from beta.
struct Board {
    alpha: i64,
    beta: i64,
    dashboard: i64,
    home: i64,
    away: i64,
}

async fn board(pool: &SqlitePool, beta_active: bool) -> Board {
    let alpha = fixtures::project(pool, "alpha", true).await;
    let beta = fixtures::project(pool, "beta", beta_active).await;
    let folder = fixtures::folder(pool, alpha.id, "A", 0).await;
    let dashboard = fixtures::dashboard(pool, folder.id, "Mixed").await;
    let home = fixtures::sql_widget(pool, dashboard.id, "SELECT 1").await;
    let away = fixtures::sql_widget_on(pool, dashboard.id, "SELECT 2", beta.id).await;
    Board {
        alpha: alpha.id,
        beta: beta.id,
        dashboard: dashboard.id,
        home: home.id,
        away: away.id,
    }
}

async fn grant(pool: &SqlitePool, user_id: i64, project_id: i64, all_folders: bool) {
    let perm = ProjectPermission {
        user_id,
        project_id,
        all_folders,
        can_browse_tables: false,
    };
    permissions::grant_project(pool, &perm).await.unwrap();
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
async fn a_viewer_runs_another_project_only_with_a_grant_on_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let board = board(pool, true).await;
    grant(pool, viewer.id, board.alpha, true).await;

    let sent = run(&state, &cookie, board.home).await;
    assert_eq!(sent.status, REACHED_THE_ENGINE);
    let sent = run(&state, &cookie, board.away).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert_eq!(sent.body, json!({ "code": "forbidden" }));
    let export = format!("/api/v1/widgets/{}/export.csv", board.away);
    let sent = post(&state, &cookie, &export, json!({ "filters": {} })).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert_eq!(logged(pool).await, [(board.alpha, Some(board.home))]);

    // A row for the project is enough: it has no folder to be granted.
    grant(pool, viewer.id, board.beta, false).await;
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
async fn a_grant_on_the_widget_project_alone_does_not_open_the_folder() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let board = board(pool, true).await;
    grant(pool, viewer.id, board.beta, true).await;
    let sent = run(&state, &cookie, board.away).await;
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
async fn an_inactive_widget_project_stops_that_widget_alone() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, viewer_cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_admin, admin_cookie) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let board = board(pool, false).await;
    grant(pool, viewer.id, board.alpha, true).await;
    grant(pool, viewer.id, board.beta, true).await;

    let sent = run(&state, &viewer_cookie, board.away).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    let sent = run(&state, &admin_cookie, board.away).await;
    assert_eq!(sent.status, StatusCode::CONFLICT);
    assert_eq!(sent.body, json!({ "code": "project_inactive" }));
    assert!(logged(pool).await.is_empty());

    let sent = run(&state, &viewer_cookie, board.home).await;
    assert_eq!(sent.status, REACHED_THE_ENGINE);
}

#[tokio::test]
async fn the_dashboard_names_the_project_each_widget_reads_from() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let board = board(pool, true).await;
    grant(pool, viewer.id, board.alpha, true).await;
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
async fn saving_a_widget_takes_an_optional_project_and_answers_the_one_in_use() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_admin, cookie) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let board = board(pool, true).await;
    // (what is sent, what is answered, what is stored)
    let cases = [
        (None, board.alpha, None),
        (Some(Value::Null), board.alpha, None),
        (Some(json!(board.alpha)), board.alpha, None),
        (Some(json!(board.beta)), board.beta, Some(board.beta)),
    ];
    for (sent_project, answered, stored) in cases {
        let mut fields = widget_fields();
        if let Some(project) = &sent_project {
            fields["project_id"] = project.clone();
        }
        let mut new = fields.clone();
        new["dashboard_id"] = json!(board.dashboard);
        let sent = post(&state, &cookie, ADMIN_WIDGETS, new).await;
        assert_eq!(sent.status, StatusCode::CREATED, "{sent_project:?}");
        assert_eq!(sent.body["project_id"], json!(answered), "{sent_project:?}");
        let id = sent.body["id"].as_i64().unwrap();
        let found = widgets::get(pool, id).await.unwrap();
        assert_eq!(found.widget.project_id, stored, "{sent_project:?}");

        // The same body moves the first widget of the board to that project.
        let uri = format!("{ADMIN_WIDGETS}/{}", board.home);
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(fields))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK, "{sent_project:?}");
        assert_eq!(sent.body["project_id"], json!(answered), "{sent_project:?}");
        let found = widgets::get(pool, board.home).await.unwrap();
        assert_eq!(found.widget.project_id, stored, "{sent_project:?}");
    }
}

#[tokio::test]
async fn a_widget_on_a_missing_project_is_invalid_and_nothing_is_saved() {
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
    assert_eq!(away.project_id, board.beta);
}

#[tokio::test]
async fn a_project_read_by_a_widget_elsewhere_is_not_deleted() {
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
