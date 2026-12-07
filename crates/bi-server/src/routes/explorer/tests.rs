use axum::http::{Method, StatusCode};
use bi_store::models::{ProjectPermission, Role};
use serde_json::json;
use sqlx::SqlitePool;

use crate::state::AppState;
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

/// Needs `just test-db`.
#[cfg(feature = "live-db")]
mod live {
    use super::*;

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
}
