//! `GET /projects/:id/labels` and `PUT /admin/projects/:id/labels/:table`:
//! who may call them, what they answer and what they refuse.

use axum::http::{Method, StatusCode};
use bi_store::models::{ProjectPermission, Role};
use bi_store::repos::permissions;
use serde_json::{Value, json};
use sqlx::SqlitePool;

use crate::state::AppState;
use crate::test_support::{self, Sent, api_request, call, fixtures, send, signed_in};

pub(super) fn read_uri(project_id: i64) -> String {
    format!("/api/v1/projects/{project_id}/labels")
}

pub(super) fn write_uri(project_id: i64, table: &str) -> String {
    format!("/api/v1/admin/projects/{project_id}/labels/{table}")
}

async fn grant(pool: &SqlitePool, user_id: i64, project_id: i64, can_browse_tables: bool) {
    let perm = ProjectPermission {
        user_id,
        project_id,
        all_folders: true,
        can_browse_tables,
    };
    permissions::grant_project(pool, &perm).await.unwrap();
}

pub(super) async fn request(
    state: &AppState,
    method: Method,
    uri: &str,
    cookie: &str,
    body: Value,
) -> Sent {
    let body = (!body.is_null()).then_some(body);
    call(state, method, uri, cookie, body).await.unwrap()
}

pub(super) async fn admin(state: &AppState) -> String {
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    cookie
}

pub(super) fn orders() -> Value {
    json!({
        "label": "الطلبات",
        "columns": [
            { "name": "total", "label": "المجموع" },
            { "name": "created_at", "label": "تاريخ الإنشاء" }
        ]
    })
}

#[tokio::test]
async fn an_empty_project_has_no_names() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let sent = request(
        &state,
        Method::GET,
        &read_uri(project.id),
        &cookie,
        Value::Null,
    )
    .await;
    assert_eq!(
        (sent.status, sent.body),
        (StatusCode::OK, json!({ "tables": [] }))
    );
}

#[tokio::test]
async fn names_are_saved_per_table_and_read_back_for_the_project() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let other = fixtures::project(&state.pool, "beta", true).await;

    let sent = request(
        &state,
        Method::PUT,
        &write_uri(project.id, "orders"),
        &cookie,
        orders(),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.body,
        json!({
            "name": "orders", "label": "الطلبات",
            "columns": [
                { "name": "created_at", "label": "تاريخ الإنشاء" },
                { "name": "total", "label": "المجموع" }
            ]
        })
    );
    let columns_only = json!({ "label": null, "columns": [{ "name": "id", "label": "الرقم" }] });
    let sent = request(
        &state,
        Method::PUT,
        &write_uri(project.id, "customers"),
        &cookie,
        columns_only,
    )
    .await;
    assert_eq!(sent.body["label"], Value::Null);
    request(
        &state,
        Method::PUT,
        &write_uri(other.id, "orders"),
        &cookie,
        orders(),
    )
    .await;

    let sent = request(
        &state,
        Method::GET,
        &read_uri(project.id),
        &cookie,
        Value::Null,
    )
    .await;
    let tables = sent.body["tables"].as_array().unwrap();
    let names: Vec<&Value> = tables.iter().map(|table| &table["name"]).collect();
    assert_eq!(names, [&json!("customers"), &json!("orders")]);
    assert_eq!(tables[1]["label"], json!("الطلبات"));
    assert_eq!(
        tables[0]["columns"],
        json!([{ "name": "id", "label": "الرقم" }])
    );
}

#[tokio::test]
async fn saving_a_table_again_replaces_it_and_no_names_delete_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let uri = write_uri(project.id, "orders");
    request(&state, Method::PUT, &uri, &cookie, orders()).await;

    let replaced = json!({ "label": "Orders", "columns": [] });
    let sent = request(&state, Method::PUT, &uri, &cookie, replaced.clone()).await;
    assert_eq!(
        sent.body,
        json!({ "name": "orders", "label": "Orders", "columns": [] })
    );

    let none = json!({ "label": null, "columns": [] });
    let sent = request(&state, Method::PUT, &uri, &cookie, none).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.body,
        json!({ "name": "orders", "label": null, "columns": [] })
    );
    let sent = request(
        &state,
        Method::GET,
        &read_uri(project.id),
        &cookie,
        Value::Null,
    )
    .await;
    assert_eq!(sent.body, json!({ "tables": [] }));
}

#[tokio::test]
async fn a_table_name_is_taken_from_the_path_decoded() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let encoded = "order%20items%2Fold";
    let sent = request(
        &state,
        Method::PUT,
        &write_uri(project.id, encoded),
        &cookie,
        orders(),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["name"], json!("order items/old"));
    let arabic = "%D8%B7%D9%84%D8%A8%D8%A7%D8%AA";
    let sent = request(
        &state,
        Method::PUT,
        &write_uri(project.id, arabic),
        &cookie,
        orders(),
    )
    .await;
    assert_eq!(sent.body["name"], json!("طلبات"));
}

#[tokio::test]
async fn a_missing_project_is_not_found_for_an_admin() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let sent = request(
        &state,
        Method::PUT,
        &write_uri(999, "orders"),
        &cookie,
        orders(),
    )
    .await;
    assert_eq!(
        (sent.status, sent.body),
        (StatusCode::NOT_FOUND, json!({ "code": "not_found" }))
    );
    let sent = request(&state, Method::GET, &read_uri(999), &cookie, Value::Null).await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn only_an_admin_writes() {
    let (_dir, state) = test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    grant(&state.pool, viewer.id, project.id, true).await;
    let sent = request(
        &state,
        Method::PUT,
        &write_uri(project.id, "orders"),
        &cookie,
        orders(),
    )
    .await;
    assert_eq!(
        (sent.status, sent.body),
        (StatusCode::FORBIDDEN, json!({ "code": "forbidden" }))
    );
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM schema_labels")
        .fetch_one(&state.pool)
        .await
        .unwrap();
    assert_eq!(count, 0);
}

/// Reading follows `GET /projects/:id/schema`: the same permission, the same
/// answers for a project that is missing, hidden or inactive.
#[tokio::test]
async fn reading_is_checked_like_the_schema() {
    let (_dir, state) = test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let inactive = fixtures::project(&state.pool, "beta", false).await;
    let admin_cookie = admin(&state).await;
    request(
        &state,
        Method::PUT,
        &write_uri(project.id, "orders"),
        &admin_cookie,
        orders(),
    )
    .await;
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();

    let uris = |id: i64| (read_uri(id), format!("/api/v1/projects/{id}/schema"));
    let status = |sent: &Sent| (sent.status, sent.body["code"].as_str().map(str::to_owned));
    let forbidden = (StatusCode::FORBIDDEN, Some("forbidden".to_owned()));

    // No grant, then a grant that does not allow browsing.
    for browse in [None, Some(false)] {
        if let Some(allowed) = browse {
            grant(&state.pool, viewer.id, project.id, allowed).await;
        }
        let sent = request(
            &state,
            Method::GET,
            &read_uri(project.id),
            &cookie,
            Value::Null,
        )
        .await;
        assert_eq!(status(&sent), forbidden);
    }
    sqlx::query("UPDATE project_permissions SET can_browse_tables = 1")
        .execute(&state.pool)
        .await
        .unwrap();
    let sent = request(
        &state,
        Method::GET,
        &read_uri(project.id),
        &cookie,
        Value::Null,
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["tables"][0]["name"], json!("orders"));

    // Missing, and inactive: the viewer and the admin get what /schema gives them.
    for id in [999, inactive.id] {
        let (labels, schema) = uris(id);
        for who in [&cookie, &admin_cookie] {
            let a = request(&state, Method::GET, &labels, who, Value::Null).await;
            let b = request(&state, Method::GET, &schema, who, Value::Null).await;
            assert_eq!(status(&a), status(&b), "{id}");
        }
    }
    let request_without_session = api_request(Method::GET, &read_uri(project.id), None, None);
    let sent = send(&state, request_without_session).await.unwrap();
    assert_eq!(sent.status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn reading_names_does_not_reach_the_project_database_or_the_query_log() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    // The project's URL variable is never set: the schema stops at
    // `source_not_configured`, the names do not need it.
    let project = fixtures::project(&state.pool, "alpha", true).await;
    request(
        &state,
        Method::PUT,
        &write_uri(project.id, "orders"),
        &cookie,
        orders(),
    )
    .await;
    let sent = request(
        &state,
        Method::GET,
        &read_uri(project.id),
        &cookie,
        Value::Null,
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}
