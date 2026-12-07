use axum::http::{Method, StatusCode};
use bi_store::models::{ProjectPermission, Role};
use serde_json::json;
use sqlx::SqlitePool;

use crate::state::AppState;
use crate::test_support::fixtures::LogRow;
use crate::test_support::{Sent, api_request, call, fixtures, send, signed_in};

async fn grant(pool: &SqlitePool, user_id: i64, project_id: i64, can_browse_tables: bool) {
    let perm = ProjectPermission {
        user_id,
        project_id,
        all_folders: true,
        can_browse_tables,
    };
    bi_store::repos::permissions::grant_project(pool, &perm)
        .await
        .unwrap();
}

pub(super) async fn get(state: &AppState, cookie: &str, uri: &str) -> Sent {
    call(state, Method::GET, uri, cookie, None).await.unwrap()
}

pub(super) fn schema_uri(project_id: i64) -> String {
    format!("/api/v1/projects/{project_id}/schema")
}

/// The test project's URL variable is never set, so a request that passes
/// every check stops at the engine with `source_not_configured`.
const REACHED_THE_ENGINE: (StatusCode, &str) =
    (StatusCode::SERVICE_UNAVAILABLE, "source_not_configured");

pub(super) fn outcome(sent: &Sent) -> (StatusCode, &str) {
    (sent.status, sent.body["code"].as_str().unwrap_or_default())
}

#[tokio::test]
async fn a_viewer_who_sees_the_dashboards_but_may_not_browse_is_forbidden() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    grant(&state.pool, viewer.id, project.id, false).await;
    let sent = get(&state, &cookie, &schema_uri(project.id)).await;
    assert_eq!(
        (sent.status, sent.body),
        (StatusCode::FORBIDDEN, json!({ "code": "forbidden" }))
    );
}

#[tokio::test]
async fn a_viewer_who_may_browse_reaches_the_engine() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    grant(&state.pool, viewer.id, project.id, true).await;
    let sent = get(&state, &cookie, &schema_uri(project.id)).await;
    assert_eq!(outcome(&sent), REACHED_THE_ENGINE);
}

#[tokio::test]
async fn an_inactive_project_is_forbidden_to_a_viewer_and_inactive_to_an_admin() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", false).await;
    let (viewer, viewer_cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    grant(&state.pool, viewer.id, project.id, true).await;
    let sent = get(&state, &viewer_cookie, &schema_uri(project.id)).await;
    assert_eq!(outcome(&sent), (StatusCode::FORBIDDEN, "forbidden"));

    let (_admin, admin_cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let sent = get(&state, &admin_cookie, &schema_uri(project.id)).await;
    assert_eq!(outcome(&sent), (StatusCode::CONFLICT, "project_inactive"));
}

#[tokio::test]
async fn an_admin_without_a_grant_row_gets_in() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let sent = get(&state, &cookie, &schema_uri(project.id)).await;
    assert_eq!(outcome(&sent), REACHED_THE_ENGINE);
}

#[tokio::test]
async fn a_missing_project_is_forbidden_to_a_viewer_and_not_found_for_an_admin() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let (_viewer, viewer_cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_admin, admin_cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let sent = get(&state, &viewer_cookie, &schema_uri(999)).await;
    assert_eq!(outcome(&sent), (StatusCode::FORBIDDEN, "forbidden"));
    let sent = get(&state, &admin_cookie, &schema_uri(999)).await;
    assert_eq!(outcome(&sent), (StatusCode::NOT_FOUND, "not_found"));
}

#[tokio::test]
async fn without_a_session_nothing_is_shown() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let request = api_request(Method::GET, &schema_uri(project.id), None, None);
    let sent = send(&state, request).await.unwrap();
    assert_eq!(
        outcome(&sent),
        (StatusCode::UNAUTHORIZED, "unauthenticated")
    );
}

pub(super) fn rows_uri(project_id: i64, table: &str, query: &str) -> String {
    format!("/api/v1/projects/{project_id}/tables/{table}/rows?{query}")
}

#[tokio::test]
async fn rows_follow_the_same_checks() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    grant(&state.pool, viewer.id, project.id, false).await;
    let uri = rows_uri(project.id, "orders", "page=1&per_page=50");
    let sent = get(&state, &cookie, &uri).await;
    assert_eq!(outcome(&sent), (StatusCode::FORBIDDEN, "forbidden"));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_page_that_reaches_the_engine_is_logged_as_explorer() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let (admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let uri = rows_uri(project.id, "orders", "page=1&per_page=50");
    let sent = get(&state, &cookie, &uri).await;
    assert_eq!(outcome(&sent), REACHED_THE_ENGINE);
    assert_eq!(
        fixtures::query_logs(&state.pool).await,
        [LogRow {
            user_id: Some(admin.id),
            project_id: project.id,
            widget_id: None,
            source: "explorer".to_owned(),
            status: "error".to_owned(),
            error_code: Some("source_not_configured".to_owned()),
            row_count: 0,
        }]
    );
}

#[tokio::test]
async fn malformed_parameters_are_invalid_input_and_not_run() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let queries = [
        "",
        "page=1",
        "per_page=50",
        "page=-1&per_page=50",
        "page=one&per_page=50",
        "page=1&per_page=50&sort_by=id",
        "page=1&per_page=50&sort_by=id&sort_dir=up",
        "page=1&per_page=50&search=x",
        "page=1&per_page=50&filter_col=id",
        "page=1&per_page=50&limit=10",
    ];
    for query in queries {
        let sent = get(&state, &cookie, &rows_uri(project.id, "orders", query)).await;
        assert_eq!(
            outcome(&sent),
            (StatusCode::UNPROCESSABLE_ENTITY, "invalid_input"),
            "{query}"
        );
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[test]
fn the_file_name_is_the_table_name_percent_encoded() {
    assert_eq!(
        super::disposition("orders"),
        "attachment; filename*=UTF-8''orders.csv"
    );
    assert_eq!(
        super::disposition("odd`name"),
        "attachment; filename*=UTF-8''odd`name.csv"
    );
    assert_eq!(
        super::disposition("a \"b\"/;عم"),
        "attachment; filename*=UTF-8''a%20%22b%22%2F%3B%D8%B9%D9%85.csv"
    );
}

#[tokio::test]
async fn an_export_follows_the_same_checks_and_is_logged_as_export() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let (viewer, viewer_cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    grant(&state.pool, viewer.id, project.id, false).await;
    let uri = format!("/api/v1/projects/{}/tables/orders/export.csv", project.id);
    let sent = get(&state, &viewer_cookie, &uri).await;
    assert_eq!(outcome(&sent), (StatusCode::FORBIDDEN, "forbidden"));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());

    let (admin, admin_cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let sent = get(&state, &admin_cookie, &format!("{uri}?sort_by=id")).await;
    assert_eq!(
        outcome(&sent),
        (StatusCode::UNPROCESSABLE_ENTITY, "invalid_input")
    );
    let sent = get(&state, &admin_cookie, &format!("{uri}?page=1&per_page=50")).await;
    assert_eq!(outcome(&sent), REACHED_THE_ENGINE);
    let logs = fixtures::query_logs(&state.pool).await;
    assert_eq!(
        logs.iter()
            .map(|log| (log.user_id, log.source.as_str()))
            .collect::<Vec<_>>(),
        [(Some(admin.id), "export")]
    );
}
