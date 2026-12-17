use super::tests::World;
use crate::test_support::{self, call, fixtures, signed_in};
use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use serde_json::{Value, json};

const PREVIEW: &str = "/api/v1/admin/assistant/review";
const PUBLISH: &str = "/api/v1/admin/assistant/publish";

fn request(catalog: &Value) -> Value {
    json!({"title":"Local board","draft":{"version":3,"link":catalog["link"],
    "questions":[{"metric":0,"dimension":1,"chart_type":"bar"},{"metric":0,"chart_type":"kpi"}]}})
}
async fn post(w: &World, path: &str, body: &Value) -> test_support::Sent {
    call(&w.state, Method::POST, path, &w.admin, Some(body.clone()))
        .await
        .unwrap()
}

#[tokio::test]
async fn no_raw_sql_wrong_kinds_hidden_references_or_cross_session_replay() {
    let w = World::new().await;
    let (_, cat) = w.link().await;
    let mut body = request(&cat);
    for (key, value) in [
        ("metric", json!(1)),
        ("metric", json!(2)),
        ("dimension", json!(0)),
        ("dimension", json!(2)),
        ("chart_type", json!("table")),
        ("sql_query", json!("SELECT 1")),
        ("project_id", json!(w.db)),
    ] {
        let mut bad = body.clone();
        bad["draft"]["questions"][0][key] = value;
        assert_eq!(
            post(&w, PREVIEW, &bad).await.status,
            StatusCode::UNPROCESSABLE_ENTITY
        );
    }
    let (_, other) = signed_in(&w.state.pool, "other@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    let _ = w.issue(&other).await;
    let sent = call(&w.state, Method::POST, PREVIEW, &other, Some(body.clone()))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    body["draft"]["version"] = json!(2);
    assert_eq!(
        post(&w, PREVIEW, &body).await.status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
}

#[tokio::test]
async fn approval_binds_actual_viewers_authorization_and_request_then_saves_only_once() {
    let w = World::new().await;
    let (_, cat) = w.link().await;
    let body = request(&cat);
    let review = post(&w, PREVIEW, &body).await;
    assert_eq!(review.status, StatusCode::OK, "{review:?}");
    assert_eq!(review.body["viewers"], 1);
    assert_eq!(
        review.body["cards"][0]["sql"],
        "SELECT DATE_FORMAT(`private_date`, '%Y-%m') AS bucket, SUM(`private_total`) AS total FROM `private_orders` GROUP BY 1 ORDER BY 1"
    );
    let mut approved = json!({"request":body,"review_id":review.body["review_id"]});
    let mut changed = approved.clone();
    changed["request"]["title"] = json!("New board");
    assert_eq!(
        post(&w, PUBLISH, &changed).await.status,
        StatusCode::CONFLICT
    );
    let (user, _) = signed_in(&w.state.pool, "reader@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(&w.state.pool, user.id, w.folder).await;
    assert_eq!(
        post(&w, PUBLISH, &approved).await.status,
        StatusCode::CONFLICT
    );
    let total = async || {
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM dashboards")
            .fetch_one(&w.state.pool)
            .await
            .unwrap()
    };
    assert_eq!(total().await, 0);
    let preview = post(&w, PREVIEW, &body).await;
    assert_eq!(preview.body["viewers"], 2);
    approved["review_id"] = preview.body["review_id"].clone();
    let result = post(&w, PUBLISH, &approved).await;
    assert_eq!(result.status, StatusCode::OK, "{result:?}");
    assert_eq!(post(&w, PUBLISH, &approved).await.body, result.body);
    assert_eq!(total().await, 1);
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM query_logs")
        .fetch_one(&w.state.pool)
        .await
        .unwrap();
    assert_eq!(count, 0);
    w.put(w.role, Value::Null).await;
    assert_eq!(
        post(&w, PUBLISH, &approved).await.status,
        StatusCode::FORBIDDEN
    );
}

#[tokio::test]
async fn same_size_different_audience_and_expired_or_replaced_review_require_a_fresh_preview() {
    let w = World::new().await;
    let (_, catalog) = w.link().await;
    let body = request(&catalog);
    let pool = &w.state.pool;
    let (first, _) = signed_in(pool, "former@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    let approval = async || {
        let res = post(&w, PREVIEW, &body).await;
        assert_eq!(res.body["viewers"], 2);
        json!({"request":body,"review_id":res.body["review_id"]})
    };
    let original = approval().await;
    sqlx::query("UPDATE users SET is_active=0 WHERE id=?")
        .bind(first.id)
        .execute(pool)
        .await
        .unwrap();
    signed_in(pool, "new@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    assert_eq!(
        post(&w, PUBLISH, &original).await.status,
        StatusCode::CONFLICT
    );
    let outdated = approval().await;
    let latest = approval().await;
    assert_eq!(
        post(&w, PUBLISH, &outdated).await.status,
        StatusCode::CONFLICT
    );
    sqlx::query("UPDATE sessions SET assistant_review_until=unixepoch()")
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(
        post(&w, PUBLISH, &latest).await.status,
        StatusCode::CONFLICT
    );
    let replaced = approval().await;
    w.issue(&w.admin).await;
    assert_eq!(
        post(&w, PUBLISH, &replaced).await.status,
        StatusCode::FORBIDDEN
    );
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM dashboards")
        .fetch_one(pool)
        .await
        .unwrap();
    assert_eq!(count, 0);
}

async fn protected_audience() -> (World, Value, i64) {
    let w = World::new().await;
    let pool = &w.state.pool;
    let (reader, _) = signed_in(pool, "reader@example.com", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(pool, reader.id, w.folder).await;
    let role: i64 = sqlx::query_scalar("SELECT role_id FROM user_roles WHERE user_id=?")
        .bind(reader.id)
        .fetch_one(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO field_sources(project_id, source_revision) VALUES (?, 1)")
        .bind(w.db)
        .execute(pool)
        .await
        .unwrap();
    let (_, catalog) = w.link().await;
    (w, request(&catalog), role)
}

async fn grant_all(w: &World, role: i64) {
    sqlx::query("INSERT INTO role_projects(role_id, project_id, builder_only) VALUES (?, ?, 1)")
        .bind(role)
        .bind(w.db)
        .execute(&w.state.pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO role_field_scopes(role_id, project_id, mode) VALUES (?, ?, 'all')")
        .bind(role)
        .bind(w.db)
        .execute(&w.state.pool)
        .await
        .unwrap();
}

async fn approval_for_two(w: &World, body: &Value) -> Value {
    let review = post(w, PREVIEW, body).await;
    assert_eq!(review.status, StatusCode::OK, "{review:?}");
    assert_eq!(review.body["viewers"], 2);
    json!({"request":body,"review_id":review.body["review_id"]})
}

#[tokio::test]
async fn protected_publication_requires_all_for_every_folder_viewer() {
    let (w, body, role) = protected_audience().await;
    assert_eq!(post(&w, PREVIEW, &body).await.status, StatusCode::FORBIDDEN);
    grant_all(&w, role).await;
    let approved = approval_for_two(&w, &body).await;
    sqlx::query(
        "UPDATE role_field_scopes SET mode='selected', selection_json='[1]'
                 WHERE role_id=? AND project_id=?",
    )
    .bind(role)
    .bind(w.db)
    .execute(&w.state.pool)
    .await
    .unwrap();
    assert_eq!(post(&w, PREVIEW, &body).await.status, StatusCode::FORBIDDEN);
    assert_eq!(
        post(&w, PUBLISH, &approved).await.status,
        StatusCode::FORBIDDEN
    );
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM dashboards")
        .fetch_one(&w.state.pool)
        .await
        .unwrap();
    assert_eq!(count, 0);
}

#[tokio::test]
async fn same_viewers_need_new_approval_after_grant_change_or_restoration() {
    let (w, body, role) = protected_audience().await;
    grant_all(&w, role).await;
    let approved = approval_for_two(&w, &body).await;
    let pool = &w.state.pool;
    // Isolate the grant itself from the global revision.
    sqlx::query("UPDATE role_projects SET builder_only=0 WHERE role_id=? AND project_id=?")
        .bind(role)
        .bind(w.db)
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(
        post(&w, PUBLISH, &approved).await.status,
        StatusCode::CONFLICT
    );
    let renewed = approval_for_two(&w, &body).await;
    sqlx::query("DELETE FROM role_projects WHERE role_id=? AND project_id=?")
        .bind(role)
        .bind(w.db)
        .execute(pool)
        .await
        .unwrap();
    grant_all(&w, role).await;
    sqlx::query("UPDATE role_projects SET builder_only=0 WHERE role_id=? AND project_id=?")
        .bind(role)
        .bind(w.db)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("UPDATE field_state SET revision=revision+2 WHERE id=1")
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(
        post(&w, PUBLISH, &renewed).await.status,
        StatusCode::CONFLICT
    );
    let fresh = approval_for_two(&w, &body).await;
    assert_eq!(post(&w, PUBLISH, &fresh).await.status, StatusCode::OK);
}

#[tokio::test]
async fn protected_retry_returns_the_same_ids_only_while_authorized() {
    let (w, body, role) = protected_audience().await;
    grant_all(&w, role).await;
    let approved = approval_for_two(&w, &body).await;
    let pool = &w.state.pool;
    let revision = async || {
        sqlx::query_scalar::<_, i64>("SELECT revision FROM field_state WHERE id=1")
            .fetch_one(pool)
            .await
            .unwrap()
    };
    let before = revision().await;
    let saved = post(&w, PUBLISH, &approved).await;
    assert_eq!(saved.status, StatusCode::OK, "{saved:?}");
    let after = revision().await;
    assert!(after > before);
    let retry = post(&w, PUBLISH, &approved).await;
    assert_eq!(retry.status, StatusCode::OK, "{retry:?}");
    assert_eq!(retry.body, saved.body);
    assert_eq!(revision().await, after);

    let mut changed = approved.clone();
    changed["request"]["title"] = json!("Different board");
    assert_eq!(
        post(&w, PUBLISH, &changed).await.status,
        StatusCode::CONFLICT
    );
    sqlx::query("DELETE FROM role_projects WHERE role_id=? AND project_id=?")
        .bind(role)
        .bind(w.db)
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(
        post(&w, PUBLISH, &approved).await.status,
        StatusCode::FORBIDDEN
    );
    grant_all(&w, role).await;
    sqlx::query("UPDATE field_state SET revision=revision+2 WHERE id=1")
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(
        post(&w, PUBLISH, &approved).await.status,
        StatusCode::CONFLICT
    );
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM dashboards")
        .fetch_one(pool)
        .await
        .unwrap();
    assert_eq!(count, 1);
}
