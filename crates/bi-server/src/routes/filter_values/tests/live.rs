//! Needs `just test-db`: lists read from a real database. Project "alpha",
//! which the dashboard sits in, has no URL, so a list can only be answered by
//! the project its query names.

use serde_json::Value;
use tower::ServiceExt;

use super::*;

const THREE: &str = "SELECT n, CONCAT('n', n) AS label FROM numbers WHERE n <= 3 ORDER BY n";

/// A dashboard in project "alpha" whose `city` list is `sql`, run on the live
/// project that cuts at `max_rows`. Returns (dashboard, live project, alpha).
async fn live_board(pool: &SqlitePool, sql: &str, max_rows: i64) -> (i64, i64, i64) {
    let alpha = fixtures::project(pool, "alpha", true).await;
    let live = fixtures::live_project(pool, max_rows).await;
    let folder = fixtures::folder(pool, alpha.id, "A", 0).await;
    let filters = vec![fixtures::values_filter("city", live.id, sql)];
    let dashboard = fixtures::dashboard_with_filters(pool, folder.id, filters).await;
    (dashboard.id, live.id, alpha.id)
}

/// The status and the whole body of an answer, which `call` cuts at 64 KB.
async fn whole(state: &AppState, cookie: &str, dashboard: i64) -> (StatusCode, Vec<u8>) {
    let uri = format!("/api/v1/dashboards/{dashboard}/filters/city/values");
    let request = test_support::api_request(Method::GET, &uri, Some(cookie), None);
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    let status = response.status();
    let body = axum::body::to_bytes(response.into_body(), 1024 * 1024)
        .await
        .unwrap();
    (status, body.to_vec())
}

#[tokio::test]
async fn a_list_is_the_engine_output_and_two_requests_run_it_once() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_admin, admin_cookie) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let (dashboard, live, alpha) = live_board(pool, THREE, 5000).await;
    grant(pool, viewer.id, alpha, true).await;
    grant(pool, viewer.id, live, false).await;

    let whole_list = json!({
        "columns": ["n", "label"],
        "rows": [[1, "n1"], [2, "n2"], [3, "n3"]],
        "truncated": false
    });
    let first = values(&state, &cookie, dashboard, "city").await;
    assert_eq!(first.status, StatusCode::OK);
    assert_eq!(first.body, whole_list);
    // The cache answers the second request, even for another user.
    for cookie in [&cookie, &admin_cookie] {
        let again = values(&state, cookie, dashboard, "city").await;
        assert_eq!(again.body, whole_list);
    }
    let logs = fixtures::query_logs(pool).await;
    assert_eq!(
        logs,
        [fixtures::LogRow {
            user_id: Some(viewer.id),
            project_id: live,
            widget_id: None,
            source: "dashboard".to_owned(),
            status: "ok".to_owned(),
            error_code: None,
            row_count: 3,
        }]
    );

    // Saving the dashboard puts the next request back on the database.
    let folder = dashboards::get(pool, dashboard).await.unwrap().folder_id;
    let save = json!({
        "folder_id": folder, "title": "Filtered", "description": "",
        "filters": [{ "name": "city", "label": "City", "kind": "text", "multiple": true,
                      "allowed_values": [],
                      "values_query": { "project_id": live, "sql": THREE } }]
    });
    let uri = format!("/api/v1/admin/dashboards/{dashboard}");
    let sent = call(&state, Method::PUT, &uri, &admin_cookie, Some(save))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    let sent = values(&state, &cookie, dashboard, "city").await;
    assert_eq!(sent.body, whole_list);
    assert_eq!(fixtures::query_logs(pool).await.len(), 2);
}

#[tokio::test]
async fn a_list_past_a_thousand_rows_is_cut_and_kept_so_the_engine_runs_it_once() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    // A million rows, of which a thousand are read: the project allows 5000.
    let sql = "SELECT a.n FROM numbers a, numbers b";
    let (dashboard, _live, _alpha) = live_board(&state.pool, sql, 5000).await;

    let mut bodies = Vec::new();
    for _ in 0..2 {
        let (status, body) = whole(&state, &cookie, dashboard).await;
        assert_eq!(status, StatusCode::OK);
        let list: Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(list["rows"].as_array().unwrap().len(), 1000);
        assert_eq!(list["truncated"], json!(true));
        bodies.push(body);
    }
    assert_eq!(bodies[0], bodies[1]);
    // The second request is the cache's: one run, one log row.
    let logs = fixtures::query_logs(&state.pool).await;
    let seen: Vec<_> = logs
        .iter()
        .map(|log| (log.status.as_str(), log.row_count))
        .collect();
    assert_eq!(seen, [("truncated", 1000)]);
}

#[tokio::test]
async fn a_list_stops_at_256_kb() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    // A thousand rows of about a kilobyte each: the project allows 8 MB.
    let sql = "SELECT REPEAT('x', 1000) AS v FROM numbers";
    let (dashboard, _live, _alpha) = live_board(&state.pool, sql, 5000).await;

    let (status, body) = whole(&state, &cookie, dashboard).await;
    assert_eq!(status, StatusCode::OK);
    assert!(body.len() <= 256 * 1024, "{} bytes", body.len());
    let list: Value = serde_json::from_slice(&body).unwrap();
    let rows = list["rows"].as_array().unwrap().len();
    assert!((200..300).contains(&rows), "{rows} rows");
    assert_eq!(list["truncated"], json!(true));
}

#[tokio::test]
async fn a_project_that_allows_less_than_a_list_keeps_its_own_limit() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (dashboard, _live, _alpha) =
        live_board(&state.pool, "SELECT n FROM numbers ORDER BY n", 2).await;
    let sent = values(&state, &cookie, dashboard, "city").await;
    assert_eq!(
        sent.body,
        json!({ "columns": ["n"], "rows": [[1], [2]], "truncated": true })
    );
}
