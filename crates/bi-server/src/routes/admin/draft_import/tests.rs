use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, locks, roles, signed_in};

const PREVIEW: &str = "/api/v1/admin/drafts/preview";

struct World {
    _dir: tempfile::TempDir,
    state: AppState,
    admin: String,
    project: i64,
    folder: i64,
}

impl World {
    async fn new() -> Self {
        let (dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let (_, admin) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
        let project = fixtures::project(pool, "sales", true).await.id;
        let folder = fixtures::folder(pool, "Orders", 0).await.id;
        Self {
            _dir: dir,
            state,
            admin,
            project,
            folder,
        }
    }

    fn draft(&self) -> Value {
        let filters = json!([{"name":"city", "label":"City", "kind":"text", "multiple":false, "allowed_values":[]}]);
        json!({
            "version":1, "grid":24, "engine":"mysql",
            "dashboard":{"ref":"board", "folder_id":self.folder, "title":"Board", "description":"", "filters":filters},
            "questions":[{
                "ref":"orders", "folder_id":self.folder, "project_id":self.project, "title":"Orders", "chart_type":"kpi",
                "sql_query":"SELECT COUNT(*) AS total FROM orders [[WHERE city = {{city}}]]",
                "rows_sql":null, "builder":null, "visual_config":{"x":null, "y":[], "money":[]}, "filters":filters
            }],
            "placements":[{"dashboard_ref":"board", "question_ref":"orders", "position":0, "tab_id":null, "width":24, "height":2}]
        })
    }

    async fn post(&self, who: &str, path: &str, body: Value) -> Sent {
        call(&self.state, Method::POST, path, who, Some(body))
            .await
            .unwrap()
    }

    async fn counts(&self) -> (i64, i64, i64) {
        sqlx::query_as("SELECT (SELECT count(*) FROM questions), (SELECT count(*) FROM dashboards), (SELECT count(*) FROM widgets)")
        .fetch_one(&self.state.pool).await.unwrap()
    }
}

#[tokio::test]
async fn preview_needs_no_source_and_only_an_unchanged_import_writes_once() {
    let w = World::new().await;
    let review = w.post(&w.admin, PREVIEW, w.draft()).await;
    assert_eq!(review.status, StatusCode::OK, "{review:?}");
    assert_eq!(review.body["folder_name"], "Orders");
    assert_eq!(review.body["project_name"], "sales");
    let fingerprint = review.body["fingerprint"].as_str().unwrap();
    assert_eq!(fingerprint.len(), 64);
    let path = format!("/api/v1/admin/drafts/import/{fingerprint}");
    let mut other = w.draft();
    other["questions"][0]["sql_query"] = json!("SELECT 1");
    let changed = w.post(&w.admin, &path, other).await;
    assert_eq!(changed.status, StatusCode::UNPROCESSABLE_ENTITY);
    let (_, second) = signed_in(&w.state.pool, "other@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    assert_eq!(
        w.post(&second, &path, w.draft()).await.status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    assert_eq!(w.counts().await, (0, 0, 0));
    let saved = w.post(&w.admin, &path, w.draft()).await;
    assert_eq!(saved.status, StatusCode::OK, "{saved:?}");
    assert!(saved.body["dashboard_id"].is_number());
    assert!(saved.body["question_ids"][0].is_number());
    assert_eq!(w.post(&w.admin, &path, w.draft()).await.body, saved.body);
    assert_eq!(w.counts().await, (1, 1, 1));
}

#[tokio::test]
async fn a_link_a_report_and_an_alert_leave_both_requests_open() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let (admin, writer) = signed_in(pool, "b@x.com", Role::Admin, 3600).await.unwrap();
    let board = fixtures::dashboard(pool, w.folder, "Shared").await.id;
    let card = fixtures::widget(pool, board, w.project, "Total", 0)
        .await
        .id;
    locks::public_link(pool, board, admin.id).await;
    locks::schedule_on(pool, board, admin.id).await;
    locks::alert_on(pool, card, admin.id).await;
    let path = reviewed_path(&w, &writer, w.draft()).await;
    let saved = w.post(&writer, &path, w.draft()).await;
    assert_eq!(saved.status, StatusCode::OK, "{saved:?}");
    assert!(saved.body["dashboard_id"].is_number());
}

#[tokio::test]
async fn preview_and_import_both_need_build_and_database_grants() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let other = fixtures::folder(pool, "Other", 1).await.id;
    let grants = [(w.folder, true)];
    let role = roles::role(pool, "Writer", &grants, &[w.project]).await;
    let (user, writer) = roles::holder(pool, "writer@x.com", role).await;
    let review = w.post(&writer, PREVIEW, w.draft()).await;
    assert_eq!(review.status, StatusCode::OK, "{review:?}");
    let path = format!(
        "/api/v1/admin/drafts/import/{}",
        review.body["fingerprint"].as_str().unwrap()
    );
    for (name, folder, databases) in [
        ("other", other, vec![w.project]),
        ("limited", w.folder, vec![]),
    ] {
        let role = roles::role(pool, name, &[(folder, true)], &databases).await;
        bi_store::repos::users::update(pool, user.id, role, true)
            .await
            .unwrap();
        for url in [PREVIEW, &path] {
            assert_eq!(
                w.post(&writer, url, w.draft()).await.status,
                StatusCode::FORBIDDEN
            );
        }
    }
    assert_eq!(w.counts().await, (0, 0, 0));
}

#[tokio::test]
async fn refuses_wrong_formats_unmatched_references_and_invalid_sql() {
    let w = World::new().await;
    for (pointer, value) in [
        ("/version", json!(2)),
        ("/grid", json!(4)),
        ("/engine", json!("sqlite")),
        ("/questions", json!([])),
        ("/questions/0/folder_id", json!(w.folder + 1)),
        ("/questions/0/chart_type", json!("text")),
        ("/questions/0/rows_sql", json!("SELECT 1")),
        ("/questions/0/filters/0/label", json!("Province")),
        ("/questions/0/sql_query", json!("DELETE FROM orders")),
        ("/questions/0/sql_query", json!("SELECT {{unknown}}")),
        (
            "/questions/0/sql_query",
            json!("SELECT 1 [[; SELECT {{city}}]]"),
        ),
        ("/dashboard/title", json!(" ")),
        ("/dashboard/description", json!("x".repeat(256 * 1024))),
        ("/placements/0/question_ref", json!("absent")),
        ("/placements/0/dashboard_ref", json!("other")),
        ("/placements/0/width", json!(25)),
        ("/placements/0/tab_id", json!(1)),
        ("/placements/0/height", json!(0)),
        ("/placements/0/position", json!(-1)),
        ("/dashboard/filters/0/allowed_values", json!(vec!["v"; 101])),
    ] {
        let mut body = w.draft();
        *body.pointer_mut(pointer).unwrap() = value;
        let sent = w.post(&w.admin, PREVIEW, body).await;
        assert_eq!(
            sent.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{pointer} {sent:?}"
        );
    }
    for pointer in [
        "",
        "/dashboard",
        "/questions/0",
        "/placements/0",
        "/questions/0/visual_config",
    ] {
        let mut body = w.draft();
        body.pointer_mut(pointer).unwrap()["unknown"] = json!(true);
        let sent = w.post(&w.admin, PREVIEW, body).await;
        assert_eq!(
            sent.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{pointer} {sent:?}"
        );
    }
    assert_eq!(w.counts().await, (0, 0, 0));
}

mod multiple;

fn mixed_draft(w: &World, second: i64) -> Value {
    let mut body = w.draft();
    body.as_object_mut().unwrap().remove("engine");
    body["version"] = json!(2);
    let mut first = body["questions"][0].take();
    first["engine"] = json!("mysql");
    first["source"] = json!("sales");
    let mut other = first.clone();
    other["ref"] = json!("refunds");
    other["source"] = json!("refunds");
    other["project_id"] = json!(second);
    body["questions"] = json!([first, other]);
    let mut placement = body["placements"][0].clone();
    placement["question_ref"] = json!("refunds");
    placement["position"] = json!(1);
    body["placements"].as_array_mut().unwrap().push(placement);
    body
}

#[tokio::test]
async fn protected_second_source_binds_viewers_and_revision_even_on_retry() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let second = fixtures::project(pool, "refunds", true).await.id;
    let body = mixed_draft(&w, second);
    let role = roles::role(pool, "Reader", &[(w.folder, false)], &[second]).await;
    roles::holder(pool, "read@example.org", role).await;
    sqlx::query("INSERT INTO field_sources(project_id,source_revision) VALUES (?,1)")
        .bind(second)
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(
        w.post(&w.admin, PREVIEW, body.clone()).await.status,
        StatusCode::FORBIDDEN
    );
    sqlx::query("INSERT INTO role_field_scopes VALUES (?,?,'all',NULL)")
        .bind(role)
        .bind(second)
        .execute(pool)
        .await
        .unwrap();
    let preview = w.post(&w.admin, PREVIEW, body.clone()).await;
    assert_eq!(preview.status, StatusCode::OK, "{preview:?}");
    let path = format!(
        "/api/v1/admin/drafts/import/{}",
        preview.body["fingerprint"].as_str().unwrap()
    );
    let saved = w.post(&w.admin, &path, body.clone()).await;
    assert_eq!(saved.status, StatusCode::OK, "{saved:?}");
    assert_eq!(w.post(&w.admin, &path, body.clone()).await.body, saved.body);
    sqlx::query("UPDATE field_state SET revision=revision+1")
        .execute(pool)
        .await
        .unwrap();
    let stale = w.post(&w.admin, &path, body.clone()).await;
    assert!(!stale.status.is_success());
    assert!(stale.body.get("dashboard_id").is_none());
    sqlx::query("DELETE FROM role_field_scopes")
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(
        w.post(&w.admin, &path, body).await.status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(w.counts().await, (2, 1, 2));
}

#[tokio::test]
async fn retry_checks_current_dashboard_dependencies_before_returning_ids() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let second = fixtures::project(pool, "other", true).await.id;
    let role = roles::role(pool, "Writer", &[(w.folder, true)], &[w.project]).await;
    let (_, writer) = roles::holder(pool, "author@example.org", role).await;
    let preview = w.post(&writer, PREVIEW, w.draft()).await;
    let path = format!(
        "/api/v1/admin/drafts/import/{}",
        preview.body["fingerprint"].as_str().unwrap()
    );
    assert_eq!(
        w.post(&writer, &path, w.draft()).await.status,
        StatusCode::OK
    );
    sqlx::query("INSERT INTO field_sources(project_id,source_revision) VALUES (?,1)")
        .bind(second)
        .execute(pool)
        .await
        .unwrap();
    fixtures::widget(pool, 1, second, "Other", 1).await;
    let retry = w.post(&writer, &path, w.draft()).await;
    assert!(!retry.status.is_success());
    assert!(retry.body.get("question_ids").is_none());
}

async fn reviewed_path(w: &World, writer: &str, body: Value) -> String {
    let review = w.post(writer, PREVIEW, body).await;
    assert_eq!(review.status, StatusCode::OK, "{review:?}");
    format!(
        "/api/v1/admin/drafts/import/{}",
        review.body["fingerprint"].as_str().unwrap()
    )
}

#[tokio::test]
async fn selected_second_source_blocks_a_reviewed_import_but_not_the_first_source_alone() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let second = fixtures::project(pool, "refunds", true).await.id;
    let body = mixed_draft(&w, second);
    let role = roles::role(pool, "Authors", &[(w.folder, true)], &[w.project, second]).await;
    let (_, writer) = roles::holder(pool, "author@example.test", role).await;
    sqlx::query("INSERT INTO field_sources(project_id,source_revision) VALUES (?,1)")
        .bind(second)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO role_field_scopes VALUES (?,?,'all',NULL)")
        .bind(role)
        .bind(second)
        .execute(pool)
        .await
        .unwrap();
    let path = reviewed_path(&w, &writer, body.clone()).await;
    sqlx::query("UPDATE role_projects SET builder_only=1 WHERE role_id=? AND project_id=?")
        .bind(role)
        .bind(second)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("UPDATE role_field_scopes SET mode='selected', selection_json=? WHERE role_id=? AND project_id=?")
        .bind(json!([{"name":"orders","columns":[{"name":"city","column_type":"varchar(80)"}]}]).to_string())
        .bind(role)
        .bind(second)
        .execute(pool)
        .await
        .unwrap();
    for url in [PREVIEW, &path] {
        let sent = w.post(&writer, url, body.clone()).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{sent:?}");
        assert_eq!(sent.body, json!({"code":"forbidden"}));
        assert_eq!(w.counts().await, (0, 0, 0));
    }
    let independent = reviewed_path(&w, &writer, w.draft()).await;
    let saved = w.post(&writer, &independent, w.draft()).await;
    assert_eq!(saved.status, StatusCode::OK, "{saved:?}");
    assert_eq!(w.counts().await, (1, 1, 1));
    assert!(fixtures::query_logs(pool).await.is_empty());
}
