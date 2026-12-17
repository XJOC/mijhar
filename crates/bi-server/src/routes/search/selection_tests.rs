use axum::extract::FromRequestParts;
use axum::http::{Method, StatusCode};
use bi_store::models::Project;
use bi_store::repos::{projects, users};
use serde_json::json;

use super::{tables, tests::URI};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::log_capture::Capture;
use crate::state::AppState;
use crate::test_support::{self, api_request, call, fixtures, roles};

async fn offline(state: &AppState) -> (Project, i64, i64, String) {
    let pool = &state.pool;
    let id = fixtures::project(pool, "sales", true).await.id;
    // A missing key fails locally before any connection can be made.
    sqlx::query(
        "UPDATE projects SET env_url_key = NULL, db_host = 'hidden.invalid', db_port = 3306,
         db_user = 'hidden_reader', db_password_enc = zeroblob(28) WHERE id = ?",
    )
    .bind(id)
    .execute(pool)
    .await
    .unwrap();
    let selected = roles::role(pool, "limited", &[], &[]).await;
    let full = roles::role(pool, "full", &[], &[id]).await;
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO role_projects (role_id, project_id, builder_only) VALUES (?, ?, 1)")
        .bind(selected)
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, 'selected', ?)")
        .bind(selected)
        .bind(id)
        .bind(r#"[{"name":"orders","columns":[{"name":"city","column_type":"varchar(80)"}]}]"#)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, 'all', NULL)")
        .bind(full)
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    let (user, cookie) = roles::holder(pool, "reader@example.test", selected).await;
    (
        projects::get(pool, id).await.unwrap(),
        user.id,
        full,
        cookie,
    )
}

#[tokio::test]
async fn failed_selection_never_retries_the_full_catalog_or_exposes_source_details() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (project, _, _, cookie) = offline(&state).await;
    let (log, _guard) = Capture::start();
    let sent = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.body["databases"],
        json!([{"id":project.id,"name":"sales","tables":null,"tables_unavailable":true}])
    );
    let log = log.text();
    assert!(!log.contains("tables left out of the search index"));
    for hidden in ["hidden.invalid", "hidden_reader", "orders", "city"] {
        assert!(!sent.body.to_string().contains(hidden));
        assert!(!log.contains(hidden));
    }
}

#[tokio::test]
async fn selected_candidate_cannot_open_full_catalog_after_role_switch() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (project, user, full, cookie) = offline(&state).await;
    let request = api_request(Method::GET, URI, Some(&cookie), None);
    let mut parts = request.into_parts().0;
    let before = BrowserAccess::from_request_parts(&mut parts, &state)
        .await
        .unwrap();
    users::update(&state.pool, user, full, true).await.unwrap();
    let after = BrowserAccess::from_request_parts(&mut parts, &state)
        .await
        .unwrap();
    for browser in [&before, &after] {
        let result = tables::read_all(&state, browser, vec![(project.clone(), true)]).await;
        assert!(matches!(result, Err(AppError::Forbidden)));
    }
}
