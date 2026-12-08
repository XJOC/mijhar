//! A filter's `values_query` through the dashboard routes: what saving
//! accepts, what reading gives back, and who sees its SQL.

use axum::http::{Method, StatusCode};
use bi_store::models::{ProjectPermission, Role};
use bi_store::repos::permissions;
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

const URI: &str = "/api/v1/admin/dashboards";

fn city(values_query: Value) -> Value {
    json!({ "name": "city", "label": "City", "kind": "text", "multiple": false,
            "allowed_values": [], "values_query": values_query })
}

/// A dashboard body for `POST` (with `folder_id`) or `PUT` (without).
fn body(folder_id: Option<i64>, filters: &[Value]) -> Value {
    let mut body = json!({ "title": "Revenue", "description": "", "layout": "seamed",
                           "filters": filters });
    if let Some(folder_id) = folder_id {
        body["folder_id"] = json!(folder_id);
    }
    body
}

async fn create(state: &AppState, cookie: &str, folder: i64, filters: &[Value]) -> Sent {
    let body = body(Some(folder), filters);
    call(state, Method::POST, URI, cookie, Some(body))
        .await
        .unwrap()
}

async fn update(state: &AppState, cookie: &str, id: i64, filters: &[Value]) -> Sent {
    let uri = format!("{URI}/{id}");
    let body = body(None, filters);
    call(state, Method::PUT, &uri, cookie, Some(body))
        .await
        .unwrap()
}

async fn read(state: &AppState, cookie: &str, id: i64) -> Sent {
    let uri = format!("/api/v1/dashboards/{id}");
    call(state, Method::GET, &uri, cookie, None).await.unwrap()
}

#[tokio::test]
async fn a_values_query_is_saved_and_read_back() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;
    let query = json!({ "project_id": project.id, "sql": "SELECT id, name FROM cities" });

    let sent = create(&state, &cookie, folder.id, &[city(query.clone())]).await;
    assert_eq!(sent.status, StatusCode::CREATED);
    assert_eq!(sent.body["filters"], json!([city(query.clone())]));
    let id = sent.body["id"].as_i64().unwrap();

    let other = json!({ "project_id": project.id, "sql": "SELECT 2" });
    let sent = update(&state, &cookie, id, &[city(other.clone())]).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["filters"], json!([city(other.clone())]));

    let sent = read(&state, &cookie, id).await;
    assert_eq!(sent.body["filters"], json!([city(other)]));

    // `null` is the same as no query, and answers as `null`.
    let sent = update(&state, &cookie, id, &[city(Value::Null)]).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["filters"], json!([city(Value::Null)]));
}

#[tokio::test]
async fn a_filter_saved_before_the_query_existed_reads_without_one_and_stays_as_it_was() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Old").await;
    let stored =
        r#"[{"name":"city","label":"City","kind":"text","multiple":false,"allowed_values":["a"]}]"#;
    sqlx::query("UPDATE dashboards SET filters_json = ? WHERE id = ?")
        .bind(stored)
        .bind(dashboard.id)
        .execute(&state.pool)
        .await
        .unwrap();

    let sent = read(&state, &cookie, dashboard.id).await;
    assert_eq!(sent.status, StatusCode::OK);
    let filter = &sent.body["filters"][0];
    assert_eq!(filter.get("values_query"), Some(&Value::Null));
    assert_eq!(filter["allowed_values"], json!(["a"]));

    // The page saves what it read, and the row keeps its shape.
    let saved = sent.body["filters"].as_array().unwrap().clone();
    let sent = update(&state, &cookie, dashboard.id, &saved).await;
    assert_eq!(sent.status, StatusCode::OK);
    let row: String = sqlx::query_scalar("SELECT filters_json FROM dashboards WHERE id = ?")
        .bind(dashboard.id)
        .fetch_one(&state.pool)
        .await
        .unwrap();
    assert_eq!(row, stored);
}

#[tokio::test]
async fn a_values_query_that_breaks_a_rule_is_refused_on_create_and_update() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "D").await;
    let sql = |text: &str| json!({ "project_id": project.id, "sql": text });
    let mut with_list = city(sql("SELECT 1"));
    with_list["allowed_values"] = json!(["a"]);
    let cases = [
        ("blank sql", city(sql("  \n"))),
        ("empty sql", city(sql(""))),
        (
            "unknown project",
            city(json!({ "project_id": 999, "sql": "SELECT 1" })),
        ),
        ("a fixed list too", with_list),
        (
            "unknown field",
            city(json!({ "project_id": project.id, "sql": "SELECT 1", "x": 1 })),
        ),
        ("no sql", city(json!({ "project_id": project.id }))),
        ("no project", city(json!({ "sql": "SELECT 1" }))),
    ];
    for (what, filter) in cases {
        let filters = std::slice::from_ref(&filter);
        let sent = create(&state, &cookie, folder.id, filters).await;
        assert_eq!(
            sent.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "create: {what}"
        );
        assert_eq!(
            sent.body,
            json!({ "code": "invalid_input" }),
            "create: {what}"
        );
        let sent = update(&state, &cookie, dashboard.id, filters).await;
        assert_eq!(
            sent.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "update: {what}"
        );
        assert_eq!(
            sent.body,
            json!({ "code": "invalid_input" }),
            "update: {what}"
        );
    }
    // Nothing was saved by any of them.
    let sent = read(&state, &cookie, dashboard.id).await;
    assert_eq!(sent.body["filters"], json!([]));
}

#[tokio::test]
async fn a_query_may_name_another_project_that_exists() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let alpha = fixtures::project(&state.pool, "alpha", true).await;
    let beta = fixtures::project(&state.pool, "beta", false).await;
    let folder = fixtures::folder(&state.pool, alpha.id, "A", 0).await;
    let query = json!({ "project_id": beta.id, "sql": "SELECT 1" });
    let sent = create(&state, &cookie, folder.id, &[city(query)]).await;
    assert_eq!(sent.status, StatusCode::CREATED);
}

#[tokio::test]
async fn a_viewer_sees_which_project_a_list_comes_from_but_never_its_sql() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (viewer, viewer_cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_me, admin_cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;
    let grant = ProjectPermission {
        user_id: viewer.id,
        project_id: project.id,
        all_folders: true,
        can_browse_tables: false,
    };
    permissions::grant_project(&state.pool, &grant)
        .await
        .unwrap();
    let query = json!({ "project_id": project.id, "sql": "SELECT secret_column FROM t" });
    let plain = json!({ "name": "day", "label": "Day", "kind": "date", "multiple": false,
                        "allowed_values": [] });
    let sent = create(&state, &admin_cookie, folder.id, &[city(query), plain]).await;
    let id = sent.body["id"].as_i64().unwrap();

    let sent = read(&state, &viewer_cookie, id).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.body["filters"][0]["values_query"],
        json!({ "project_id": project.id })
    );
    assert_eq!(
        sent.body["filters"][1].get("values_query"),
        Some(&Value::Null)
    );
    assert!(!sent.body.to_string().contains("secret_column"));

    let sent = read(&state, &admin_cookie, id).await;
    assert_eq!(
        sent.body["filters"][0]["values_query"]["sql"],
        json!("SELECT secret_column FROM t")
    );
}
