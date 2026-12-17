use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::reports::{self, RunTrigger};
use serde_json::{Value, json};

use super::tests::body;
use crate::mail::config::{MailConfig, Security};
use crate::state::AppState;
use crate::test_support::{call, fixtures, signed_in, state};

const ROOT: &str = "/api/v1/admin/schedules";

async fn denied(state: &AppState, cookie: &str, method: Method, path: &str, draft: Option<Value>) {
    let sent = call(state, method, path, cookie, draft).await.unwrap();
    assert_eq!(sent.status, StatusCode::FORBIDDEN, "{path}");
    assert_eq!(sent.body, json!({"code":"forbidden"}));
}

async fn setup() -> (tempfile::TempDir, AppState, String, Value, Value, i64) {
    let (dir, mut state) = state().await.unwrap();
    std::sync::Arc::make_mut(&mut state.config).mail = Some(MailConfig {
        host: "127.0.0.1".into(),
        port: 0,
        security: Security::Plain,
        login: None,
        from: "reports@example.invalid".parse().unwrap(),
    });
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.invalid", Role::Admin, 3600)
        .await
        .unwrap();
    let (viewer, _) = signed_in(pool, "viewer@example.invalid", Role::Viewer, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Reports", 0).await.id;
    fixtures::grant_folder(pool, viewer.id, folder).await;
    let first = fixtures::project(pool, "first", true).await.id;
    let second = fixtures::project(pool, "second", true).await.id;
    fixtures::grant_database(pool, viewer.id, second).await;
    let mixed = fixtures::dashboard(pool, folder, "Mixed").await.id;
    let safe = fixtures::dashboard(pool, folder, "Independent").await.id;
    for dashboard in [mixed, safe] {
        fixtures::widget(pool, dashboard, first, "Visible", 0).await;
    }
    let hidden = fixtures::widget(pool, mixed, second, "Private", 1).await;
    let mut draft = body(mixed, &[viewer.id]);
    draft["hidden_widgets"] = json!([hidden.id]);
    (dir, state, cookie, draft, body(safe, &[viewer.id]), second)
}

async fn save(state: &AppState, cookie: &str, draft: &Value) -> i64 {
    let sent = call(state, Method::POST, ROOT, cookie, Some(draft.clone()))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    sent.body["id"].as_i64().unwrap()
}

async fn protect(state: &AppState, source: i64) {
    sqlx::query("INSERT INTO field_sources(project_id,source_revision) VALUES (?,1)")
        .bind(source)
        .execute(&state.pool)
        .await
        .unwrap();
    // Even retaining full access for the recipient cannot authorize mail.
    let grants = sqlx::query(
        "INSERT INTO role_field_scopes(role_id, project_id, mode) \
         SELECT role_id, project_id, 'all' FROM role_projects WHERE project_id = ?",
    )
    .bind(source)
    .execute(&state.pool)
    .await
    .unwrap();
    assert_eq!(grants.rows_affected(), 1);
}

#[tokio::test]
async fn admin_cannot_save_or_try_a_draft_excluding_the_only_protected_card() {
    let (_dir, state, cookie, draft, safe, source) = setup().await;
    let id = save(&state, &cookie, &safe).await;
    protect(&state, source).await;
    let _turn = state.mail_turn.take().await.unwrap();
    for endpoint in ["", "/preview", "/test"] {
        denied(
            &state,
            &cookie,
            Method::POST,
            &format!("{ROOT}{endpoint}"),
            Some(draft.clone()),
        )
        .await;
    }
    denied(
        &state,
        &cookie,
        Method::PUT,
        &format!("{ROOT}/{id}"),
        Some(draft),
    )
    .await;
    assert_eq!(reports::list(&state.pool).await.unwrap().len(), 1);
    assert_eq!(
        reports::get(&state.pool, id).await.unwrap().dashboard_id,
        safe["dashboard_id"].as_i64().unwrap()
    );
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn existing_report_cannot_be_retargeted_redrawn_or_started_but_can_be_deleted() {
    let (_dir, state, cookie, draft, safe, source) = setup().await;
    let id = save(&state, &cookie, &draft).await;
    let path = format!("{ROOT}/{id}");
    let run = reports::start_run(
        &state.pool,
        id,
        RunTrigger::Schedule,
        crate::test_support::reports::at("2020-01-01 08:00:00"),
        &Default::default(),
    )
    .await
    .unwrap();
    protect(&state, source).await;
    let _turn = state.mail_turn.take().await.unwrap();
    for next in [draft, safe] {
        denied(&state, &cookie, Method::PUT, &path, Some(next)).await;
    }
    denied(
        &state,
        &cookie,
        Method::GET,
        &format!("{path}/runs/{run}/html"),
        None,
    )
    .await;
    denied(&state, &cookie, Method::POST, &format!("{path}/send"), None).await;
    assert_eq!(reports::runs(&state.pool, id, 2).await.unwrap().len(), 1);
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
    let deleted = call(&state, Method::DELETE, &path, &cookie, None)
        .await
        .unwrap();
    assert_eq!(deleted.status, StatusCode::NO_CONTENT);
    assert!(reports::list(&state.pool).await.unwrap().is_empty());
}

#[tokio::test]
async fn a_previously_checked_draft_expires_on_revision_change() {
    let (_dir, state, _, draft, _, _) = setup().await;
    let draft: super::body::ScheduleDraft = serde_json::from_value(draft).unwrap();
    let now = crate::dates::now();
    let checked = draft.check_rule(&state, now).await.unwrap();
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(&state.pool)
        .await
        .unwrap();
    let result =
        crate::reports::preview_draft(&state, &checked.input, &checked.loaded, "Admin", now).await;
    assert!(matches!(result, Err(crate::error::AppError::Forbidden)));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}
