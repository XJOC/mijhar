use super::tests::{LINK, World};
use crate::test_support::{call, fixtures, roles};
use axum::http::{Method, StatusCode};
use bi_store::repos::folders::{self, FolderInput};
use serde_json::{Value, json};

async fn protect(w: &World) {
    sqlx::query("INSERT INTO field_sources(project_id,source_revision) VALUES (?,1)")
        .bind(w.db)
        .execute(&w.state.pool)
        .await
        .unwrap();
}

async fn all(w: &World, role: i64) {
    sqlx::query("INSERT INTO role_field_scopes(role_id,project_id,mode) VALUES (?,?,'all')")
        .bind(role)
        .bind(w.db)
        .execute(&w.state.pool)
        .await
        .unwrap();
}

async fn retry(w: &World, cookie: &str, options: &Value) -> StatusCode {
    let body = json!({"revision":options["revision"],"fields":[0]});
    call(&w.state, Method::POST, LINK, cookie, Some(body))
        .await
        .unwrap()
        .status
}

async fn assert_sessions(w: &World, role: i64, sessions: i64, links: i64, reviews: i64) {
    let counts: (i64, i64, i64, i64) = sqlx::query_as(
        "SELECT count(*), count(s.assistant_hash), count(s.assistant_scope),
                count(s.assistant_review)
         FROM sessions s JOIN user_roles u ON u.user_id=s.user_id WHERE u.role_id=?",
    )
    .bind(role)
    .fetch_one(&w.state.pool)
    .await
    .unwrap();
    assert_eq!(counts, (sessions, links, links, reviews));
}

async fn preview(w: &World, cookie: &str, catalog: &Value) -> Value {
    let request = json!({"title":"Board","draft":{"version":3,"link":catalog["link"],
        "questions":[{"metric":0,"chart_type":"kpi"}]}});
    let preview = call(
        &w.state,
        Method::POST,
        "/api/v1/admin/assistant/review",
        cookie,
        Some(request.clone()),
    )
    .await
    .unwrap();
    assert_eq!(preview.status, StatusCode::OK);
    json!({"request":request,"review_id":preview.body["review_id"]})
}

#[tokio::test]
async fn policy_checks_the_target_even_without_a_holder() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let writer = roles::role(pool, "Writer", &[(w.folder, true)], &[w.db]).await;
    let reader = roles::role(pool, "Reader", &[(w.folder, false)], &[w.db]).await;
    let missing = roles::role(pool, "Missing", &[(w.folder, true)], &[]).await;
    protect(&w).await;
    all(&w, reader).await;
    for role in [writer, reader, missing] {
        assert_eq!(
            w.put(role, w.policy()).await.status,
            StatusCode::UNPROCESSABLE_ENTITY
        );
    }
    all(&w, writer).await;
    assert_eq!(
        w.put(writer, w.policy()).await.status,
        StatusCode::NO_CONTENT
    );
    sqlx::query("UPDATE role_projects SET builder_only=1 WHERE role_id=?")
        .bind(writer)
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(
        w.put(writer, w.policy()).await.status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    sqlx::query(
        "UPDATE role_field_scopes SET mode='selected',selection_json='[1]' WHERE role_id=?",
    )
    .bind(writer)
    .execute(pool)
    .await
    .unwrap();
    assert_eq!(
        w.put(writer, w.policy()).await.status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    let (_, cookie) = roles::holder(pool, "limited@x.com", writer).await;
    assert!(w.options(&cookie).await.is_null());
    assert_eq!(
        retry(&w, &cookie, &json!({"revision":"old"})).await,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        call(&w.state, Method::DELETE, LINK, &cookie, None)
            .await
            .unwrap()
            .status,
        StatusCode::NO_CONTENT
    );
}

#[tokio::test]
async fn scope_loss_revokes_every_session_without_disturbing_an_independent_link() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let role = roles::role(pool, "Writer", &[(w.folder, true)], &[w.db]).await;
    let (_, first) = roles::holder(pool, "first@x.com", role).await;
    let (_, second) = roles::holder(pool, "second@x.com", role).await;
    protect(&w).await;
    all(&w, role).await;
    let mut independent = w.policy();
    independent["project_id"] = json!(fixtures::project(pool, "separate", true).await.id);
    w.put(w.role, independent).await;
    let other = w.issue(&w.admin).await;
    w.put(role, w.policy()).await;
    let old = w.options(&first).await;
    let token = w.issue(&first).await;
    let sibling = w.issue(&second).await;
    let catalog = w.catalog(&token).await;
    assert_eq!(catalog.status, StatusCode::OK);
    preview(&w, &first, &catalog.body).await;
    assert_sessions(&w, role, 2, 2, 1).await;
    sqlx::query("DELETE FROM role_field_scopes WHERE role_id=?")
        .bind(role)
        .execute(pool)
        .await
        .unwrap();
    assert_sessions(&w, role, 2, 0, 0).await;
    assert_sessions(&w, w.role, 1, 1, 0).await;
    assert_eq!(w.catalog(&token).await.status, StatusCode::UNAUTHORIZED);
    all(&w, role).await;
    assert!(w.options(&first).await.is_null());
    assert_eq!(retry(&w, &first, &old).await, StatusCode::FORBIDDEN);
    assert_eq!(w.catalog(&sibling).await.status, StatusCode::UNAUTHORIZED);
    w.put(role, w.policy()).await;
    let fresh = w.issue(&first).await;
    assert_eq!(w.catalog(&token).await.status, StatusCode::UNAUTHORIZED);
    assert_eq!(w.catalog(&fresh).await.status, StatusCode::OK);
    assert_eq!(w.catalog(&other).await.status, StatusCode::OK);
}

#[tokio::test]
async fn protection_and_source_revision_require_a_fresh_selection_even_for_admin() {
    let w = World::new().await;
    let (token, _) = w.link().await;
    let legacy = w.options(&w.admin).await;
    protect(&w).await;
    assert_sessions(&w, w.role, 1, 0, 0).await;
    assert_eq!(retry(&w, &w.admin, &legacy).await, StatusCode::CONFLICT);
    let current = w.options(&w.admin).await;
    assert_eq!(current["linked"], false);
    assert_ne!(current["revision"], legacy["revision"]);
    assert_eq!(w.catalog(&token).await.status, StatusCode::UNAUTHORIZED);
    let token = w.issue(&w.admin).await;
    sqlx::query("UPDATE field_sources SET source_revision=2")
        .execute(&w.state.pool)
        .await
        .unwrap();
    assert_sessions(&w, w.role, 1, 0, 0).await;
    assert_eq!(w.catalog(&token).await.status, StatusCode::UNAUTHORIZED);
    assert_eq!(retry(&w, &w.admin, &current).await, StatusCode::CONFLICT);
    let token = w.issue(&w.admin).await;
    sqlx::query("UPDATE field_sources SET suspended=1")
        .execute(&w.state.pool)
        .await
        .unwrap();
    assert_sessions(&w, w.role, 1, 0, 0).await;
    assert!(w.options(&w.admin).await.is_null());
    assert_eq!(
        w.put(w.role, w.policy()).await.status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    sqlx::query("UPDATE field_sources SET suspended=0")
        .execute(&w.state.pool)
        .await
        .unwrap();
    assert_eq!(w.catalog(&token).await.status, StatusCode::UNAUTHORIZED);
    assert!(w.options(&w.admin).await.is_null());
}

#[tokio::test]
async fn publish_rejects_a_review_already_revoked_by_source_rotation() {
    let w = World::new().await;
    protect(&w).await;
    let (token, catalog) = w.link().await;
    let approval = preview(&w, &w.admin, &catalog).await;
    assert_sessions(&w, w.role, 1, 1, 1).await;
    sqlx::query("UPDATE field_sources SET source_revision=2")
        .execute(&w.state.pool)
        .await
        .unwrap();
    assert_sessions(&w, w.role, 1, 0, 0).await;
    let sent = call(
        &w.state,
        Method::POST,
        "/api/v1/admin/assistant/publish",
        &w.admin,
        Some(approval),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert_sessions(&w, w.role, 1, 0, 0).await;
    assert_eq!(w.catalog(&token).await.status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn losing_the_last_build_folder_removes_a_protected_policy() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let role = roles::role(pool, "Builder", &[(w.folder, true)], &[w.db]).await;
    let (_, cookie) = roles::holder(pool, "builder@x.com", role).await;
    protect(&w).await;
    all(&w, role).await;
    assert_eq!(w.put(role, w.policy()).await.status, StatusCode::NO_CONTENT);
    let token = w.issue(&cookie).await;
    sqlx::query("UPDATE role_folders SET can_build=0 WHERE role_id=?")
        .bind(role)
        .execute(pool)
        .await
        .unwrap();
    assert_sessions(&w, role, 1, 0, 0).await;
    assert!(w.options(&cookie).await.is_null());
    sqlx::query("UPDATE role_folders SET can_build=1 WHERE role_id=?")
        .bind(role)
        .execute(pool)
        .await
        .unwrap();
    assert!(w.options(&cookie).await.is_null());
    assert_eq!(w.catalog(&token).await.status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn catalog_forbids_a_retained_credential_after_loss_of_inherited_build_access() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let child = fixtures::subfolder(pool, w.folder, "Destination", 0).await;
    let role = roles::role(pool, "Writer", &[(w.folder, true)], &[w.db]).await;
    let (_, cookie) = roles::holder(pool, "writer@example.test", role).await;
    protect(&w).await;
    all(&w, role).await;
    let mut policy = w.policy();
    policy["folder_id"] = json!(child.id);
    assert_eq!(w.put(role, policy).await.status, StatusCode::NO_CONTENT);
    let token = w.issue(&cookie).await;
    let catalog = w.catalog(&token).await;
    assert_eq!(catalog.status, StatusCode::OK);
    preview(&w, &cookie, &catalog.body).await;

    // Moving the destination changes inheritance without touching role_folders.
    folders::update(
        pool,
        child.id,
        &FolderInput {
            parent_id: None,
            name: child.name,
            sort_order: 0,
        },
    )
    .await
    .unwrap();
    assert_sessions(&w, role, 1, 1, 1).await;
    assert_eq!(w.catalog(&token).await.status, StatusCode::FORBIDDEN);
    assert_sessions(&w, role, 1, 0, 0).await;
    assert_eq!(w.catalog(&token).await.status, StatusCode::UNAUTHORIZED);
}

mod stale;
