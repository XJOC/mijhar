//! The Excel export routes against the database `just test-db` starts. The
//! cells of each type are checked in the engine's live tests, which can read
//! the file; here the routes are checked as a client meets them.

use axum::body::{Bytes, to_bytes};
use axum::http::{HeaderMap, Method, StatusCode};
use bi_store::models::{Project, Role};
use bi_store::repos::projects::{self, ConnectionInput, ProjectInput};
use serde_json::{Value, json};
use sqlx::SqlitePool;
use tempfile::TempDir;
use tower::ServiceExt;

use crate::query::exports::Exports;
use crate::state::AppState;
use crate::test_support::{self, api_request, fixtures, signed_in};

async fn state() -> (TempDir, AppState, std::path::PathBuf) {
    let (dir, mut state) = test_support::state().await.unwrap();
    let exports = dir.path().join("exports");
    std::fs::create_dir(&exports).unwrap();
    state.exports = Exports::new(exports.clone());
    (dir, state, exports)
}

async fn post(
    state: &AppState,
    cookie: &str,
    uri: &str,
    body: Value,
) -> (StatusCode, HeaderMap, Bytes) {
    let request = api_request(Method::POST, uri, Some(cookie), Some(body));
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    let (status, headers) = (response.status(), response.headers().clone());
    let body = to_bytes(response.into_body(), 1 << 24).await.unwrap();
    (status, headers, body)
}

fn contains(haystack: &[u8], needle: &str) -> bool {
    haystack
        .windows(needle.len())
        .any(|window| window == needle.as_bytes())
}

/// The report header, decoded.
fn report(headers: &HeaderMap) -> Value {
    let text = headers["x-export-report"].to_str().unwrap();
    let raw = text.as_bytes();
    let mut bytes = Vec::new();
    let mut i = 0;
    while i < raw.len() {
        if raw[i] == b'%' {
            bytes.push(u8::from_str_radix(&text[i + 1..i + 3], 16).unwrap());
            i += 3;
        } else {
            bytes.push(raw[i]);
            i += 1;
        }
    }
    serde_json::from_slice(&bytes).unwrap()
}

#[tokio::test]
async fn a_card_is_exported_cut_at_the_projects_rows_and_logged() {
    let (_dir, state, exports) = state().await;
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::live_project(&state.pool, 10).await;
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Board").await;
    let widget = fixtures::sql_widget(
        &state.pool,
        dashboard.id,
        project.id,
        "SELECT n FROM numbers ORDER BY n",
    )
    .await;
    let uri = format!("/api/v1/widgets/{}/export.xlsx", widget.id);

    let (status, headers, body) = post(&state, &cookie, &uri, json!({ "filters": {} })).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(headers["x-row-count"], "10");
    assert_eq!(headers["x-truncated"], "true");
    assert_eq!(
        headers["content-disposition"],
        format!("attachment; filename=\"widget-{}.xlsx\"", widget.id).as_str()
    );
    assert_eq!(headers["content-length"], body.len().to_string().as_str());
    assert!(body.starts_with(b"PK\x03\x04"));
    assert!(contains(&body, "xl/worksheets/sheet1.xml"));
    let logs = fixtures::query_logs(&state.pool).await;
    assert_eq!(
        (
            logs[0].source.as_str(),
            logs[0].status.as_str(),
            logs[0].row_count
        ),
        ("export", "truncated", 10)
    );
    assert_eq!(std::fs::read_dir(&exports).unwrap().count(), 0);
}

/// The live project, stopping a query after half a second.
async fn quick_project(pool: &SqlitePool) -> Project {
    let project = fixtures::live_project(pool, 5000).await;
    let input = ProjectInput {
        name: project.name.clone(),
        slug: project.slug.clone(),
        kind: project.kind.clone(),
        connection: ConnectionInput::EnvUrl("MIJHAR_TEST_URL".to_owned()),
        db_name: project.db_name.clone(),
        max_connections: project.max_connections,
        max_rows: project.max_rows,
        max_bytes: project.max_bytes,
        query_timeout_ms: 500,
        is_active: true,
    };
    projects::update(pool, project.id, &input).await.unwrap()
}

/// A dashboard of three cards on a project that stops a query after half
/// a second: a short one, one that never ends, and one over the `types` table.
async fn timed_board(state: &AppState) -> (i64, [i64; 3]) {
    let project = quick_project(&state.pool).await;
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "مبيعات: الشهر").await;
    let pool = &state.pool;
    let first = fixtures::sql_widget(
        pool,
        dashboard.id,
        project.id,
        "SELECT n FROM numbers WHERE n <= 5",
    )
    .await;
    let slow = fixtures::sql_widget(
        pool,
        dashboard.id,
        project.id,
        "SELECT SUM(a.n * b.n + c.n) AS s FROM numbers a, numbers b, numbers c",
    )
    .await;
    let types = fixtures::sql_widget(
        pool,
        dashboard.id,
        project.id,
        "SELECT id, c_ubig FROM types",
    )
    .await;
    (dashboard.id, [first.id, slow.id, types.id])
}

#[tokio::test]
async fn a_dashboard_with_a_card_that_times_out_still_ships_and_names_it() {
    let (_dir, state, exports) = state().await;
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (dashboard, [first, slow, types]) = timed_board(&state).await;

    let uri = format!("/api/v1/dashboards/{dashboard}/export.xlsx");
    let (status, headers, body) = post(
        &state,
        &cookie,
        &uri,
        json!({ "filters": {}, "tab_id": null }),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert!(
        body.starts_with(b"PK\x03\x04"),
        "the file starts with the ZIP signature"
    );
    // The overview, the first card and the types card; the slow one has none.
    assert!(contains(&body, "xl/worksheets/sheet3.xml"));
    assert!(!contains(&body, "xl/worksheets/sheet4.xml"));
    let report = report(&headers);
    assert_eq!(report["sheets"], json!(3));
    assert_eq!(
        report["failed"],
        json!([{ "id": slow, "title": "Query", "code": "query_timeout" }])
    );
    assert_eq!(report["truncated"], json!([]));
    assert_eq!(
        headers["content-disposition"],
        "attachment; filename*=UTF-8''%D9%85%D8%A8%D9%8A%D8%B9%D8%A7%D8%AA-%20%D8%A7%D9%84%D8%B4%D9%87%D8%B1.xlsx"
    );

    let logs = fixtures::query_logs(&state.pool).await;
    let ended: Vec<_> = logs
        .iter()
        .map(|l| (l.widget_id.unwrap(), l.status.as_str(), l.source.as_str()))
        .collect();
    assert_eq!(
        ended,
        [
            (first, "ok", "export"),
            (slow, "timeout", "export"),
            (types, "ok", "export")
        ]
    );
    assert_eq!(
        std::fs::read_dir(&exports).unwrap().count(),
        0,
        "the folder went with the body"
    );
    assert!(state.exports.try_take().is_ok(), "the place is free again");
}

#[tokio::test]
async fn a_workbook_of_many_cards_holds_one_folder_while_it_is_made() {
    let (_dir, state, exports) = state().await;
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::live_project(&state.pool, 5000).await;
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Board").await;
    fixtures::sql_widget(
        &state.pool,
        dashboard.id,
        project.id,
        "SELECT n FROM numbers",
    )
    .await;
    let uri = format!("/api/v1/dashboards/{}/export.xlsx", dashboard.id);
    let request = api_request(
        Method::POST,
        &uri,
        Some(&cookie),
        Some(json!({ "filters": {}, "tab_id": null })),
    );
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    // The response is made but not read: its folder and the place are held.
    assert_eq!(std::fs::read_dir(&exports).unwrap().count(), 1);
    let second = post(
        &state,
        &cookie,
        &uri,
        json!({ "filters": {}, "tab_id": null }),
    )
    .await;
    assert_eq!(second.0, StatusCode::TOO_MANY_REQUESTS);
    // A client that goes away frees both.
    drop(response);
    assert_eq!(std::fs::read_dir(&exports).unwrap().count(), 0);
    assert!(state.exports.try_take().is_ok());
}

#[tokio::test]
async fn a_workbook_past_its_ceiling_is_a_gateway_timeout_and_leaves_nothing() {
    let (_dir, mut state, exports) = state().await;
    state.exports.budget = std::time::Duration::from_millis(800);
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    // The project allows 10 seconds, so only the ceiling can stop this card.
    let project = fixtures::live_project(&state.pool, 5000).await;
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Board").await;
    let sql = "SELECT SUM(a.n * b.n + c.n) AS s FROM numbers a, numbers b, numbers c";
    fixtures::sql_widget(&state.pool, dashboard.id, project.id, sql).await;
    let uri = format!("/api/v1/dashboards/{}/export.xlsx", dashboard.id);
    let (status, _, body) = post(
        &state,
        &cookie,
        &uri,
        json!({ "filters": {}, "tab_id": null }),
    )
    .await;
    assert_eq!(status, StatusCode::GATEWAY_TIMEOUT);
    assert_eq!(
        serde_json::from_slice::<Value>(&body).unwrap(),
        json!({ "code": "export_timeout" })
    );
    assert_eq!(std::fs::read_dir(&exports).unwrap().count(), 0);
    assert!(state.exports.try_take().is_ok(), "the place is free again");
}

#[tokio::test]
async fn a_card_past_the_workbooks_room_is_cut_and_the_next_is_left_out() {
    let (_dir, mut state, _exports) = state().await;
    state.exports.room = 2000;
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::live_project(&state.pool, 5000).await;
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Board").await;
    let sql = "SELECT n FROM numbers ORDER BY n";
    let first = fixtures::sql_widget(&state.pool, dashboard.id, project.id, sql).await;
    let second = fixtures::sql_widget(&state.pool, dashboard.id, project.id, sql).await;
    let uri = format!("/api/v1/dashboards/{}/export.xlsx", dashboard.id);
    let (status, headers, _) = post(
        &state,
        &cookie,
        &uri,
        json!({ "filters": {}, "tab_id": null }),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let report = report(&headers);
    assert_eq!(report["truncated"][0]["id"], json!(first.id));
    assert_eq!(
        report["failed"],
        json!([{ "id": second.id, "title": "Query", "code": "export_too_large" }])
    );
    // Only the first card has a sheet, besides the overview.
    assert_eq!(report["sheets"], json!(2));
}
