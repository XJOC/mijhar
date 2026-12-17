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

pub(super) async fn setup() -> (tempfile::TempDir, AppState, String, Value, Value, i64) {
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

pub(super) async fn save(state: &AppState, cookie: &str, draft: &Value) -> i64 {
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

#[tokio::test]
async fn suspended_report_hides_history_and_recipients_but_still_allows_leaving() {
    let (_dir, state, cookie, mut draft, safe, source) = setup().await;
    draft["name"] = json!("Private schedule");
    let recipient = format!("mijhar_session=test-session-{}", draft["recipients"][0]);
    let id = save(&state, &cookie, &draft).await;
    let other = save(&state, &cookie, &safe).await;
    let values = bi_store::json_fields::PublicFilters(
        [("area".into(), vec!["Private value".into()])].into(),
    );
    reports::start_run(
        &state.pool,
        id,
        RunTrigger::Schedule,
        crate::dates::now(),
        &values,
    )
    .await
    .unwrap();
    protect(&state, source).await;
    sqlx::query("UPDATE field_sources SET suspended = 1 WHERE project_id = ?")
        .bind(source)
        .execute(&state.pool)
        .await
        .unwrap();
    denied(&state, &cookie, Method::GET, &format!("{ROOT}/{id}"), None).await;
    let listed = call(&state, Method::GET, ROOT, &cookie, None)
        .await
        .unwrap();
    let detail = call(
        &state,
        Method::GET,
        &format!("{ROOT}/{other}"),
        &cookie,
        None,
    )
    .await
    .unwrap();
    assert_eq!(detail.status, StatusCode::OK);
    assert_eq!(detail.body["id"], other);
    let mut visible = detail.body;
    visible.as_object_mut().unwrap().remove("runs");
    assert_eq!(listed.body, json!([visible]));
    let path = format!("/api/v1/schedules/{id}/leave");
    let name = call(&state, Method::GET, &path, &recipient, None)
        .await
        .unwrap();
    assert_eq!(name.body, json!({"name":""}));
    let left = call(&state, Method::POST, &path, &recipient, None)
        .await
        .unwrap();
    assert_eq!(left.status, StatusCode::NO_CONTENT);
    assert!(
        reports::recipients(&state.pool, id).await.unwrap()[0]
            .left_at
            .is_some()
    );
}

#[tokio::test]
async fn protection_before_the_first_body_chunk_blocks_pending_report_responses() {
    use crate::test_support::api_request;
    use tower::ServiceExt;

    let (_dir, state, cookie, draft, _, source) = setup().await;
    let id = save(&state, &cookie, &draft).await;
    let recipient = format!("mijhar_session=test-session-{}", draft["recipients"][0]);
    let mut pending = Vec::new();
    for (url, session) in [
        (ROOT.to_owned(), &cookie),
        (format!("{ROOT}/{id}"), &cookie),
        (format!("/api/v1/schedules/{id}/leave"), &recipient),
    ] {
        let req = api_request(Method::GET, &url, Some(session), None);
        let response = crate::routes::router(state.clone())
            .oneshot(req)
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()["cache-control"], "private, no-store");
        pending.push(response.into_body());
    }
    protect(&state, source).await;
    for response in pending {
        assert!(axum::body::to_bytes(response, 65536).await.is_err());
    }
}
