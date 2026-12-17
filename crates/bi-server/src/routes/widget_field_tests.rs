use axum::http::{Method, StatusCode};
use bi_engine::limits::Output;
use bi_store::models::{Role, User};
use serde_json::json;
use tower::ServiceExt;

use super::Target;
use crate::query::cache::Owner;
use crate::rbac::FolderAccess;
use crate::rbac::content::ContentAccess;
use crate::routes::access::grants_and_folders;
use crate::state::AppState;
use crate::test_support::{self, api_request, call, fixtures, signed_in};

async fn warm(state: &AppState, user_id: i64) -> (Owner, i64) {
    let pool = &state.pool;
    let project = fixtures::project(pool, "alpha", true).await;
    let folder = fixtures::folder(pool, "A", 0).await;
    fixtures::grant_folder(pool, user_id, folder.id).await;
    let board = fixtures::dashboard(pool, folder.id, "Mixed").await;
    let widget =
        fixtures::rows_widget(pool, board.id, project.id, "SELECT 1", "SELECT 1 AS n").await;
    let other = fixtures::project(pool, "beta", true).await;
    fixtures::sql_widget(pool, board.id, other.id, "SELECT 2").await;
    let owner = Owner {
        project_id: project.id,
        dashboard_id: board.id,
        widget_id: widget.id,
    };
    let output = Output {
        chunks: vec![br#"{"rows":[["cached"]]}"#.to_vec()],
        rows: 1,
        truncated: false,
    };
    state.cache.keep(owner, Default::default(), output);
    (owner, other.id)
}

async fn protect_sibling(
    pool: &sqlx::SqlitePool,
    other: i64,
    viewer: &User,
) -> (FolderAccess, ContentAccess) {
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other)
        .execute(pool)
        .await
        .unwrap();
    let (perms, access) = grants_and_folders(pool, viewer.role, viewer.id)
        .await
        .unwrap();
    let content = ContentAccess::load(pool, viewer.role, &perms)
        .await
        .unwrap();
    (access, content)
}

#[tokio::test]
async fn protected_sibling_blocks_direct_requests_and_bypasses_even_an_admin_cache_hit() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_, admin) = signed_in(pool, "a@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (owner, other) = warm(&state, viewer.id).await;
    let id = owner.widget_id;
    let uri = format!("/api/v1/widgets/{id}");
    let run = format!("{uri}/run");
    let body = json!({"filters": {}});
    let hit = call(&state, Method::POST, &run, &cookie, Some(body.clone()))
        .await
        .unwrap();
    assert_eq!(hit.body["rows"], json!([["cached"]]));

    let (access, content) = protect_sibling(pool, other, &viewer).await;
    assert!(matches!(
        Target::open_with(
            &state,
            viewer.role,
            &access,
            &content,
            Some(owner.dashboard_id),
            id
        )
        .await,
        Err(crate::error::AppError::Forbidden)
    ));
    let rows = json!({"filters": {}, "by": {"column":"n","value":"1"}});
    for (route, input) in [
        ("run", &body),
        ("export.csv", &body),
        ("rows", &rows),
        ("rows.csv", &rows),
    ] {
        let sent = call(
            &state,
            Method::POST,
            &format!("{uri}/{route}"),
            &cookie,
            Some(input.clone()),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{route}");
        assert_eq!(sent.body, json!({"code":"forbidden"}));
    }
    assert!(fixtures::query_logs(pool).await.is_empty());
    let fresh = call(&state, Method::POST, &run, &admin, Some(body))
        .await
        .unwrap();
    assert_eq!(fresh.body, json!({"code":"source_not_configured"}));
    assert_eq!(fixtures::query_logs(pool).await.len(), 1);
}

#[tokio::test]
async fn cached_body_is_cancelled_when_folder_is_revoked_and_restored() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let (owner, _) = warm(&state, viewer.id).await;
    let uri = format!("/api/v1/widgets/{}/run", owner.widget_id);
    let request = api_request(
        Method::POST,
        &uri,
        Some(&cookie),
        Some(json!({"filters":{}})),
    );
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()["cache-control"], "private, no-store");
    let board = bi_store::repos::dashboards::get(pool, owner.dashboard_id)
        .await
        .unwrap();
    fixtures::revoke_folder(pool, viewer.id, board.folder_id).await;
    fixtures::grant_folder(pool, viewer.id, board.folder_id).await;
    assert!(
        axum::body::to_bytes(response.into_body(), 1024)
            .await
            .is_err()
    );
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn revocation_while_waiting_releases_the_slot_before_execution() {
    use crate::auth::BrowserAccess;
    use crate::query::slot::Slots;
    use axum::extract::FromRequestParts;

    let (_dir, mut state) = test_support::state().await.unwrap();
    state.slots = Slots::new(1);
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "A", 0).await;
    fixtures::grant_folder(pool, viewer.id, folder.id).await;
    let (mut parts, _) = api_request(Method::POST, "/", Some(&cookie), None).into_parts();
    let access = BrowserAccess::from_request_parts(&mut parts, &state)
        .await
        .unwrap();

    let held = state.slots.take().await.unwrap();
    let pending = super::checked_slot(&state, &access);
    tokio::pin!(pending);
    tokio::select! {
        biased;
        _ = &mut pending => panic!("slot was already held"),
        _ = std::future::ready(()) => {}
    }
    fixtures::revoke_folder(pool, viewer.id, folder.id).await;
    fixtures::grant_folder(pool, viewer.id, folder.id).await;
    drop(held);
    assert!(matches!(
        pending.await,
        Err(crate::error::AppError::Forbidden)
    ));
    tokio::select! {
        biased;
        slot = state.slots.take() => assert!(slot.is_ok()),
        _ = std::future::ready(()) => panic!("slot was not released"),
    }
}

#[tokio::test]
async fn selected_cannot_open_a_sibling_but_all_can_without_cache() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, _) = signed_in(pool, "v@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let (owner, other) = warm(&state, viewer.id).await;
    let viewer = bi_store::repos::users::get(pool, viewer.id).await.unwrap();
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO role_projects (role_id, project_id, builder_only) VALUES (?, ?, 1)")
        .bind(viewer.role_id)
        .bind(other)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(r#"INSERT INTO role_field_scopes VALUES (?, ?, 'selected', '[{"name":"orders","columns":["total"]}]')"#)
        .bind(viewer.role_id).bind(other).execute(pool).await.unwrap();
    assert!(matches!(
        Target::open(&state, &viewer, owner.widget_id).await,
        Err(crate::error::AppError::Forbidden)
    ));
    sqlx::query("UPDATE role_field_scopes SET mode = 'all', selection_json = NULL WHERE role_id = ? AND project_id = ?")
        .bind(viewer.role_id).bind(other).execute(pool).await.unwrap();
    let target = Target::open(&state, &viewer, owner.widget_id)
        .await
        .unwrap();
    assert!(target.protected);
}
