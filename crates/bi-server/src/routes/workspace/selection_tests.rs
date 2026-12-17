use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::permissions;
use serde_json::{Value, json};
use sqlx::SqlitePool;

use crate::rbac;
use crate::state::AppState;
use crate::test_support::{self, call, fixtures, roles, signed_in};

async fn protect(pool: &SqlitePool, source: i64, limited: i64, full: i64) {
    sqlx::query("UPDATE role_projects SET builder_only=1 WHERE role_id=? AND project_id=?")
        .bind(limited)
        .bind(source)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(source)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO role_field_scopes (role_id, project_id, mode, selection_json)
         VALUES (?1, ?3, 'selected', ?4), (?2, ?3, 'all', NULL)",
    )
    .bind(limited)
    .bind(full)
    .bind(source)
    .bind(r#"[{"name":"orders","columns":[{"name":"city","column_type":"varchar(80)"}]}]"#)
    .execute(pool)
    .await
    .unwrap();
}

async fn tree(state: &AppState, cookie: &str) -> Value {
    let sent = call(state, Method::GET, "/api/v1/workspace/tree", cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    sent.body
}

#[tokio::test]
async fn selected_discovery_preserves_sql_and_content_boundaries() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let source = fixtures::project(pool, "sales", true).await.id;
    let legacy = fixtures::project(pool, "archive", true).await.id;
    let folder = fixtures::folder(pool, "Reports", 0).await.id;
    let folders = [(folder, false)];
    let limited = roles::role(pool, "Limited", &folders, &[source, legacy]).await;
    let full = roles::role(pool, "Full", &folders, &[source, legacy]).await;
    let (reader, selected) = roles::holder(pool, "limited@example.com", limited).await;
    let (_, all) = roles::holder(pool, "full@example.com", full).await;
    let (_, admin) = signed_in(pool, "admin@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO questions_all (folder_id, project_id, title, chart_type, sql_query)
         VALUES (?, ?, 'Protected', 'table', 'SELECT 1')",
    )
    .bind(folder)
    .bind(source)
    .execute(pool)
    .await
    .unwrap();
    protect(pool, source, limited, full).await;

    let old = json!({"id":legacy,"name":"archive","kind":"mysql","is_active":true});
    let narrow = tree(&state, &selected).await;
    assert_eq!(
        narrow["databases"],
        json!([old, {
            "id":source,"name":"sales","kind":"mysql","is_active":true,
            "field_scope":"selected","builder_only":true
        }])
    );
    assert_eq!(narrow["projects"][0]["question_count"], 0);
    let perms = permissions::for_user(pool, reader.id).await.unwrap();
    assert!(!rbac::writes_sql(reader.role, &perms, source));
    assert!(!rbac::authors_questions(reader.role, &perms, source));
    for cookie in [&all, &admin] {
        let wide = tree(&state, cookie).await;
        assert_eq!(
            wide["databases"],
            json!([old, {
                "id":source,"name":"sales","kind":"mysql","is_active":true,
                "field_scope":"all","builder_only":false
            }])
        );
        assert_eq!(wide["projects"][0]["question_count"], 1);
    }
}

#[tokio::test]
async fn selected_tree_query_count_is_independent_of_dashboard_count() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let source = fixtures::project(pool, "orders", true).await.id;
    let folder = fixtures::folder(pool, "Reports", 0).await.id;
    let limited = roles::role(pool, "Limited", &[(folder, false)], &[source]).await;
    let full = roles::role(pool, "Full", &[], &[source]).await;
    let (_, cookie) = roles::holder(pool, "limited@example.com", limited).await;
    protect(pool, source, limited, full).await;
    fixtures::dashboard(pool, folder, "First").await;

    let counted = test_support::counting::Counted::new(&state, "tree-selected").await;
    let uri = "/api/v1/workspace/tree";
    counted.statements(uri, &cookie).await;
    let before = counted.statements(uri, &cookie).await;
    assert!(before > 0);
    for n in 0..30 {
        fixtures::dashboard(pool, folder, &format!("Report {n}")).await;
    }
    assert_eq!(counted.statements(uri, &cookie).await, before);
    let shown = tree(&state, &cookie).await;
    assert_eq!(
        shown["projects"][0]["dashboards"].as_array().unwrap().len(),
        31
    );
}
