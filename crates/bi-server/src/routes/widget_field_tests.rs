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
    cache_result(state, owner).await;
    (owner, other.id)
}

async fn cache_result(state: &AppState, owner: Owner) {
    let output = Output {
        chunks: vec![br#"{"rows":[["cached"]]}"#.to_vec()],
        rows: 1,
        truncated: false,
    };
    let (revision, key) = test_support::warm_widget(state, owner, Default::default(), output).await;
    let hit = state.cache.get_at(revision, owner.widget_id, &key).unwrap();
    assert_eq!(hit.concat(), br#"{"rows":[["cached"]]}"#);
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
    // Exercise the protected bypass even with a hit at the new revision.
    cache_result(&state, owner).await;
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

#[tokio::test]
async fn late_widget_results_do_not_cross_definitions_at_the_same_revision() {
    use crate::query::cache::generation;
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(pool, "alpha", true).await;
    let other = fixtures::project(pool, "beta", true).await;
    let folder = fixtures::folder(pool, "A", 0).await;
    let board = fixtures::dashboard(pool, folder.id, "D").await;
    let card = fixtures::sql_widget(pool, board.id, project.id, "SELECT 1").await;
    let id = card.id;
    let uri = format!("/api/v1/widgets/{id}/run");
    let read = || {
        call(
            &state,
            Method::POST,
            &uri,
            &cookie,
            Some(json!({"filters":{}})),
        )
    };
    let revision = generation(pool).await.unwrap();
    let output = || Output {
        chunks: vec![br#"{"rows":[[1]]}"#.to_vec()],
        rows: 1,
        truncated: false,
    };
    let mut input = fixtures::input_of(card);
    for (source, sql) in [(other.id, "SELECT 1"), (other.id, "SELECT 2")] {
        let previous = Target::open(&state, &admin, id).await.unwrap();
        input.project_id = Some(source);
        input.sql_query = sql.into();
        bi_store::repos::widgets::update(pool, id, &input)
            .await
            .unwrap();
        assert_eq!(generation(pool).await.unwrap(), revision);
        state.cache.forget_widget(id);
        state.cache.keep_at(
            revision,
            previous.owner(),
            previous.cache_values(&Default::default()).unwrap(),
            output(),
        );
        assert_eq!(
            read().await.unwrap().body,
            json!({"code":"source_not_configured"})
        );
        let current = Target::open(&state, &admin, id).await.unwrap();
        test_support::warm_widget(&state, current.owner(), Default::default(), output()).await;
        assert_eq!(read().await.unwrap().body["rows"], json!([[1]]));
    }
}

#[tokio::test]
async fn removing_a_protected_sibling_does_not_revive_a_shared_hit() {
    use crate::query::cache::{execution_values, generation};
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let alpha = fixtures::project(pool, "alpha", true).await;
    let beta = fixtures::project(pool, "beta", true).await;
    let folder = fixtures::folder(pool, "A", 0).await;
    let board = fixtures::dashboard(pool, folder.id, "D").await;
    let card = fixtures::sql_widget(pool, board.id, alpha.id, "SELECT 1").await;
    protect_sibling(pool, beta.id, &admin).await;
    let revision = generation(pool).await.unwrap();
    let public = Target::open_public(&state, board.id, card.id)
        .await
        .unwrap();
    let values = public.resolve(&state, &Default::default()).unwrap();
    assert!(
        execution_values(&values, &public.definition)
            .unwrap()
            .is_empty()
    );
    let write = || {
        state.cache.keep_at(
            revision,
            public.owner(),
            values.clone(),
            Output {
                chunks: vec![br#"{"rows":[[5]]}"#.to_vec()],
                rows: 1,
                truncated: false,
            },
        )
    };
    let uri = format!("/api/v1/widgets/{}/run", card.id);
    let read = || {
        call(
            &state,
            Method::POST,
            &uri,
            &cookie,
            Some(json!({"filters":{}})),
        )
    };
    write();
    assert_eq!(read().await.unwrap().body["rows"], json!([[5]]));
    let sibling = fixtures::widget(pool, board.id, beta.id, "Other", 1).await;
    bi_store::repos::widgets::delete(pool, sibling.id)
        .await
        .unwrap();
    state.cache.forget_widget(sibling.id);
    write();
    assert_eq!(
        read().await.unwrap().body,
        json!({"code":"source_not_configured"})
    );
}
