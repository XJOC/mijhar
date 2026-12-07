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

async fn get(state: &AppState, cookie: &str, uri: &str) -> Sent {
    call(state, Method::GET, uri, cookie, None).await.unwrap()
}

fn schema_uri(project_id: i64) -> String {
    format!("/api/v1/projects/{project_id}/schema")
}

/// The test project's URL variable is never set, so a request that passes
/// every check stops at the engine with `source_not_configured`.
const REACHED_THE_ENGINE: (StatusCode, &str) =
    (StatusCode::SERVICE_UNAVAILABLE, "source_not_configured");

fn outcome(sent: &Sent) -> (StatusCode, &str) {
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

fn rows_uri(project_id: i64, table: &str, query: &str) -> String {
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

/// Needs `just test-db`.
#[cfg(feature = "live-db")]
mod live {
    use axum::body::to_bytes;
    use axum::http::HeaderMap;
    use tower::ServiceExt;

    use super::*;

    /// The status, headers and body bytes, for responses that are not JSON or
    /// whose headers matter.
    async fn raw(state: &AppState, cookie: &str, uri: &str) -> (StatusCode, HeaderMap, Vec<u8>) {
        let request = api_request(Method::GET, uri, Some(cookie), None);
        let response = crate::routes::router(state.clone())
            .oneshot(request)
            .await
            .unwrap();
        let (parts, body) = response.into_parts();
        let bytes = to_bytes(body, 1024 * 1024).await.unwrap();
        (parts.status, parts.headers, bytes.to_vec())
    }

    pub(super) async fn admin_on_live_db(
        max_rows: i64,
    ) -> (tempfile::TempDir, AppState, String, i64) {
        let (dir, state) = crate::test_support::state().await.unwrap();
        let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::live_project(&state.pool, max_rows).await;
        (dir, state, cookie, project.id)
    }

    #[tokio::test]
    async fn the_schema_lists_tables_columns_and_relations() {
        let (_dir, state, cookie, project) = admin_on_live_db(5000).await;
        let sent = get(&state, &cookie, &schema_uri(project)).await;
        assert_eq!(sent.status, StatusCode::OK);
        let tables = sent.body["tables"].as_array().unwrap();
        let names: Vec<&str> = tables.iter().filter_map(|t| t["name"].as_str()).collect();
        assert!(names.contains(&"customers") && names.contains(&"odd`name"));
        assert!(!names.contains(&"secret"));
        let table = |name: &str| tables.iter().find(|t| t["name"] == name).unwrap();
        assert_eq!(
            table("orders")["columns"],
            json!([
                { "name": "id", "type": "int", "primary_key": true },
                { "name": "customer_id", "type": "int", "primary_key": false },
                { "name": "note", "type": "varchar", "primary_key": false },
            ])
        );
        assert_eq!(
            table("orders")["relations"],
            json!([{ "column": "customer_id", "ref_table": "customers", "ref_column": "id" }])
        );
        assert!(table("orders")["approx_rows"].is_u64());
        assert!(table("customer_orders")["approx_rows"].is_null());
        assert!(fixtures::query_logs(&state.pool).await.is_empty());
    }

    /// The catalog goes with the pool: right after the project points at
    /// another database, the schema shows that database, though the old
    /// catalog would still be fresh for a minute.
    #[tokio::test]
    async fn changing_the_project_drops_its_catalog() {
        let (_dir, state, cookie, project) = admin_on_live_db(5000).await;
        let sent = get(&state, &cookie, &schema_uri(project)).await;
        assert_eq!(sent.status, StatusCode::OK);

        let row = bi_store::repos::projects::get(&state.pool, project)
            .await
            .unwrap();
        let mut fields = fixtures::project_fields(&row);
        fields["db_name"] = json!("other_db");
        let uri = format!("/api/v1/admin/projects/{project}");
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(fields))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);

        let sent = get(&state, &cookie, &schema_uri(project)).await;
        assert_eq!(sent.status, StatusCode::OK);
        let names: Vec<&str> = sent.body["tables"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|t| t["name"].as_str())
            .collect();
        assert_eq!(names, ["secret"]);
    }

    fn rows_of(body: &[u8]) -> serde_json::Value {
        serde_json::from_slice(body).unwrap()
    }

    fn ids(body: &serde_json::Value) -> Vec<i64> {
        body["rows"]
            .as_array()
            .unwrap()
            .iter()
            .map(|row| row[0].as_i64().unwrap())
            .collect()
    }

    /// Customer 1 has orders 10, 20, ..., 100; four of their notes hold
    /// "order". Sorted down three to a page, that is 90, 70, 30, then 10.
    #[tokio::test]
    async fn every_parameter_reaches_the_engine_and_each_page_is_logged() {
        let (_dir, state, cookie, project) = admin_on_live_db(5000).await;
        let query = "per_page=3&sort_by=id&sort_dir=desc&search_col=note&search=order\
                     &filter_col=customer_id&filter_val=1";
        let first = rows_uri(project, "orders", &format!("page=1&{query}"));
        let (status, headers, body) = raw(&state, &cookie, &first).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(headers["x-has-next"], "true");
        let body = rows_of(&body);
        assert_eq!(body["columns"], json!(["id", "customer_id", "note"]));
        assert_eq!(body["truncated"], json!(false));
        assert_eq!(ids(&body), [90, 70, 30]);

        let second = rows_uri(project, "orders", &format!("page=2&{query}"));
        let (status, headers, body) = raw(&state, &cookie, &second).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(headers["x-has-next"], "false");
        assert_eq!(ids(&rows_of(&body)), [10]);

        let logs = fixtures::query_logs(&state.pool).await;
        let summary: Vec<_> = logs
            .iter()
            .map(|log| (log.source.as_str(), log.status.as_str(), log.row_count))
            .collect();
        assert_eq!(summary, [("explorer", "ok", 3), ("explorer", "ok", 1)]);
    }

    #[tokio::test]
    async fn a_page_out_of_range_is_refused_by_the_engine() {
        let (_dir, state, cookie, project) = admin_on_live_db(5000).await;
        for query in [
            "page=0&per_page=50",
            "page=1&per_page=201",
            "page=1&per_page=0",
        ] {
            let sent = get(&state, &cookie, &rows_uri(project, "orders", query)).await;
            assert_eq!(
                outcome(&sent),
                (StatusCode::UNPROCESSABLE_ENTITY, "explorer_invalid_page"),
                "{query}"
            );
        }
        let sent = get(
            &state,
            &cookie,
            &rows_uri(project, "orders", "page=1&per_page=200"),
        )
        .await;
        assert_eq!(sent.status, StatusCode::OK);
    }

    #[tokio::test]
    async fn names_outside_the_catalog_are_refused() {
        let (_dir, state, cookie, project) = admin_on_live_db(5000).await;
        let page = "page=1&per_page=5";
        for table in ["missing", "Orders", "secret", "other_db.secret"] {
            let sent = get(&state, &cookie, &rows_uri(project, table, page)).await;
            assert_eq!(
                outcome(&sent),
                (StatusCode::NOT_FOUND, "explorer_unknown_table"),
                "{table}"
            );
        }
        let sort = format!("{page}&sort_by=ID&sort_dir=asc");
        let sent = get(&state, &cookie, &rows_uri(project, "orders", &sort)).await;
        assert_eq!(
            outcome(&sent),
            (StatusCode::UNPROCESSABLE_ENTITY, "explorer_unknown_column")
        );
        // A name with a backtick, sent URL-encoded, is a table like any other.
        let sent = get(&state, &cookie, &rows_uri(project, "odd%60name", page)).await;
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["rows"], json!([[1], [2]]));
    }

    fn export_uri(project_id: i64, table: &str, query: &str) -> String {
        format!("/api/v1/projects/{project_id}/tables/{table}/export.csv?{query}")
    }

    /// The query of the paging test, without paging: the file holds the
    /// same four rows in the same order.
    #[tokio::test]
    async fn an_export_applies_the_same_sort_search_and_filter() {
        let (_dir, state, cookie, project) = admin_on_live_db(5000).await;
        let query = "sort_by=id&sort_dir=desc&search_col=note&search=order\
                     &filter_col=customer_id&filter_val=1&page=2&per_page=3";
        let uri = export_uri(project, "orders", query);
        let (status, headers, body) = raw(&state, &cookie, &uri).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(headers["content-type"], "text/csv; charset=utf-8");
        assert_eq!(
            headers["content-disposition"],
            "attachment; filename*=UTF-8''orders.csv"
        );
        assert_eq!(headers["x-row-count"], "4");
        assert!(headers.get("x-truncated").is_none());
        let expected = "\u{FEFF}id,customer_id,note\r\n90,1,order 90\r\n70,1,order 70\r\n\
                        30,1,order 30\r\n10,1,order 10\r\n";
        assert_eq!(String::from_utf8(body).unwrap(), expected);
        let logs = fixtures::query_logs(&state.pool).await;
        assert_eq!(
            (
                logs[0].source.as_str(),
                logs[0].status.as_str(),
                logs[0].row_count
            ),
            ("export", "ok", 4)
        );
    }

    #[tokio::test]
    async fn an_export_past_max_rows_is_cut_and_says_so() {
        let (_dir, state, cookie, project) = admin_on_live_db(25).await;
        let uri = export_uri(project, "orders", "sort_by=id&sort_dir=asc");
        let (status, headers, body) = raw(&state, &cookie, &uri).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(headers["x-truncated"], "true");
        assert_eq!(headers["x-row-count"], "25");
        assert!(body.starts_with(b"\xEF\xBB\xBFid,customer_id,note\r\n1,2,order 1\r\n"));
        let text = String::from_utf8(body).unwrap();
        assert_eq!(text.lines().count(), 26);
        assert!(text.ends_with("25,6,50% off\r\n"));
        let logs = fixtures::query_logs(&state.pool).await;
        assert_eq!(
            (logs[0].source.as_str(), logs[0].status.as_str()),
            ("export", "truncated")
        );
    }

    #[tokio::test]
    async fn an_export_of_a_table_outside_the_catalog_is_not_found() {
        let (_dir, state, cookie, project) = admin_on_live_db(5000).await;
        let sent = get(&state, &cookie, &export_uri(project, "secret", "")).await;
        assert_eq!(
            outcome(&sent),
            (StatusCode::NOT_FOUND, "explorer_unknown_table")
        );
    }
}
