//! `GET /dashboards/:id/filters/:name/values`: who may ask, what a list is
//! answered from, and what it leaves behind in the cache and the log.

use axum::http::{Method, StatusCode};
use bi_engine::limits::Output;
use bi_store::models::{ProjectPermission, Role};
use bi_store::repos::{dashboards, permissions};
use serde_json::json;
use sqlx::SqlitePool;

use crate::query::cache::ValuesOwner;
use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

#[cfg(feature = "live-db")]
mod live;

/// Project "alpha" with a dashboard in its folder "A", and an active project
/// "beta" with no folder. The `city` filter's list is `sql`, run on alpha, or
/// on beta when `on_beta`.
struct Board {
    alpha: i64,
    beta: i64,
    dashboard: i64,
}

async fn board(pool: &SqlitePool, sql: &str, on_beta: bool) -> Board {
    let alpha = fixtures::project(pool, "alpha", true).await;
    let beta = fixtures::project(pool, "beta", true).await;
    let folder = fixtures::folder(pool, alpha.id, "A", 0).await;
    let reads = if on_beta { beta.id } else { alpha.id };
    let filters = vec![
        fixtures::values_filter("city", reads, sql),
        fixtures::text_filter("day"),
    ];
    let dashboard = fixtures::dashboard_with_filters(pool, folder.id, filters).await;
    Board {
        alpha: alpha.id,
        beta: beta.id,
        dashboard: dashboard.id,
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

async fn values(state: &AppState, cookie: &str, dashboard: i64, filter: &str) -> Sent {
    let uri = format!("/api/v1/dashboards/{dashboard}/filters/{filter}/values");
    call(state, Method::GET, &uri, cookie, None).await.unwrap()
}

/// Puts a list in the cache as if the filter had been asked for. The
/// projects' URLs are never set, so a request that reaches the engine
/// answers `source_not_configured` instead.
fn prefill(state: &AppState, dashboard: i64, project: i64, filter: &str) {
    let output = Output {
        chunks: vec![br#"{"columns":["c"],"rows":[["cached"]],"truncated":false}"#.to_vec()],
        rows: 1,
        truncated: false,
    };
    let owner = ValuesOwner {
        dashboard_id: dashboard,
        project_id: project,
    };
    state.cache.keep_values(owner, filter, output);
}

const REACHED_THE_ENGINE: StatusCode = StatusCode::SERVICE_UNAVAILABLE;

#[tokio::test]
async fn a_viewer_without_the_folder_is_forbidden_and_nothing_runs() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let board = board(&state.pool, "SELECT 1", false).await;
    prefill(&state, board.dashboard, board.alpha, "city");

    // The folder is checked before the cache is read, and before the filter
    // is looked up: a name that does not exist answers the same.
    for name in ["city", "day", "nope"] {
        let sent = values(&state, &cookie, board.dashboard, name).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{name}");
        assert_eq!(sent.body, json!({ "code": "forbidden" }));
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_list_from_another_project_needs_a_grant_on_that_project_too() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let board = board(pool, "SELECT 1", true).await;
    grant(pool, viewer.id, board.alpha, true).await;
    prefill(&state, board.dashboard, board.beta, "city");

    let sent = values(&state, &cookie, board.dashboard, "city").await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert!(fixtures::query_logs(pool).await.is_empty());

    // A row for the project is enough: it has no folder to be granted.
    grant(pool, viewer.id, board.beta, false).await;
    let sent = values(&state, &cookie, board.dashboard, "city").await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["rows"], json!([["cached"]]));
}

#[tokio::test]
async fn a_filter_that_is_missing_or_has_no_query_is_not_found() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let board = board(&state.pool, "SELECT 1", false).await;
    for (dashboard, name) in [
        (board.dashboard, "day"),
        (board.dashboard, "nope"),
        (999, "city"),
    ] {
        let sent = values(&state, &cookie, dashboard, name).await;
        assert_eq!(sent.status, StatusCode::NOT_FOUND, "{dashboard} {name}");
        assert_eq!(sent.body, json!({ "code": "not_found" }));
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_name_with_spaces_and_arabic_letters_is_found() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let alpha = fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, alpha.id, "A", 0).await;
    let name = "مدينة العميل";
    let filters = vec![fixtures::values_filter(name, alpha.id, "SELECT 1")];
    let dashboard = fixtures::dashboard_with_filters(&state.pool, folder.id, filters).await;
    prefill(&state, dashboard.id, alpha.id, name);

    let encoded = "%D9%85%D8%AF%D9%8A%D9%86%D8%A9%20%D8%A7%D9%84%D8%B9%D9%85%D9%8A%D9%84";
    let sent = values(&state, &cookie, dashboard.id, encoded).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["rows"], json!([["cached"]]));
}

#[tokio::test]
async fn a_cached_list_does_not_reach_the_engine_and_is_not_logged() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let board = board(&state.pool, "SELECT 1", false).await;
    prefill(&state, board.dashboard, board.alpha, "city");

    for _ in 0..2 {
        let sent = values(&state, &cookie, board.dashboard, "city").await;
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(
            sent.body,
            json!({ "columns": ["c"], "rows": [["cached"]], "truncated": false })
        );
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_list_that_is_not_cached_runs_on_the_query_project_and_is_logged_without_a_widget() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let board = board(&state.pool, "SELECT 1", true).await;
    let sent = values(&state, &cookie, board.dashboard, "city").await;
    assert_eq!(sent.status, REACHED_THE_ENGINE);
    assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
    let logs = fixtures::query_logs(&state.pool).await;
    assert_eq!(
        logs,
        [fixtures::LogRow {
            user_id: Some(admin.id),
            project_id: board.beta,
            widget_id: None,
            source: "dashboard".to_owned(),
            status: "error".to_owned(),
            error_code: Some("source_not_configured".to_owned()),
            row_count: 0,
        }]
    );
}

#[tokio::test]
async fn saving_the_dashboard_or_its_project_drops_the_cached_list() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let board = board(&state.pool, "SELECT 1", false).await;
    prefill(&state, board.dashboard, board.alpha, "city");
    let sent = values(&state, &cookie, board.dashboard, "city").await;
    assert_eq!(sent.status, StatusCode::OK);

    let folder = dashboards::get(&state.pool, board.dashboard)
        .await
        .unwrap()
        .folder_id;
    let save = json!({
        "folder_id": folder, "title": "Filtered", "description": "",
        "filters": [{ "name": "city", "label": "City", "kind": "text", "multiple": true,
                      "allowed_values": [],
                      "values_query": { "project_id": board.alpha, "sql": "SELECT 2" } }]
    });
    let uri = format!("/api/v1/admin/dashboards/{}", board.dashboard);
    let sent = call(&state, Method::PUT, &uri, &cookie, Some(save))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    let sent = values(&state, &cookie, board.dashboard, "city").await;
    assert_eq!(sent.status, REACHED_THE_ENGINE);

    prefill(&state, board.dashboard, board.alpha, "city");
    let project = json!({
        "name": "alpha", "slug": "alpha", "kind": "mysql", "env_url_key": "ALPHA_URL", "connection": null,
        "db_name": "alpha", "max_connections": 3, "max_rows": 10, "max_bytes": 8_388_608,
        "query_timeout_ms": 10_000, "is_active": true
    });
    let uri = format!("/api/v1/admin/projects/{}", board.alpha);
    let sent = call(&state, Method::PUT, &uri, &cookie, Some(project))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    let sent = values(&state, &cookie, board.dashboard, "city").await;
    assert_eq!(sent.status, REACHED_THE_ENGINE);
}

#[tokio::test]
async fn a_query_the_engine_refuses_answers_its_code() {
    let cases = [
        ("DELETE FROM cities", "sql_not_select"),
        ("SELECT * FROM other_db.cities", "sql_foreign_database"),
        ("SELECT 1; SELECT 2", "sql_multiple_statements"),
        // The list runs with no filter values, so a variable has none to take.
        ("SELECT 1 WHERE a = {{city}}", "template_undefined_variable"),
    ];
    for (sql, code) in cases {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let board = board(&state.pool, sql, false).await;
        let sent = values(&state, &cookie, board.dashboard, "city").await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{sql}");
        assert_eq!(sent.body, json!({ "code": code }), "{sql}");
    }
}

#[tokio::test]
async fn a_blocked_list_is_logged_without_a_widget() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let board = board(&state.pool, "DELETE FROM cities", false).await;
    let sent = values(&state, &cookie, board.dashboard, "city").await;
    assert_eq!(sent.body, json!({ "code": "sql_not_select" }));
    let logs = fixtures::query_logs(&state.pool).await;
    assert_eq!(
        logs,
        [fixtures::LogRow {
            user_id: Some(admin.id),
            project_id: board.alpha,
            widget_id: None,
            source: "dashboard".to_owned(),
            status: "blocked".to_owned(),
            error_code: Some("sql_not_select".to_owned()),
            row_count: 0,
        }]
    );
}

#[tokio::test]
async fn an_inactive_query_project_runs_nothing() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, viewer_cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_admin, admin_cookie) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let board = board(pool, "SELECT 1", true).await;
    grant(pool, viewer.id, board.alpha, true).await;
    grant(pool, viewer.id, board.beta, false).await;
    sqlx::query("UPDATE projects SET is_active = 0 WHERE id = ?")
        .bind(board.beta)
        .execute(pool)
        .await
        .unwrap();

    let sent = values(&state, &viewer_cookie, board.dashboard, "city").await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    let sent = values(&state, &admin_cookie, board.dashboard, "city").await;
    assert_eq!(sent.status, StatusCode::CONFLICT);
    assert_eq!(sent.body, json!({ "code": "project_inactive" }));
    assert!(fixtures::query_logs(pool).await.is_empty());
}
