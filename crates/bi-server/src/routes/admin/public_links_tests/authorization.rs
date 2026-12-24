use std::time::Duration;

use axum::extract::FromRequestParts;
use axum::http::header;
use bi_store::StoreError;
use bi_store::json_fields::PublicFilters;
use bi_store::repos::{dashboards, locks, trash};
use futures_util::StreamExt;
use tower::ServiceExt;

use super::*;
use crate::auth::AdminAccess;
use crate::query::unattended::branch_filters;
use crate::test_support::api_request;

#[tokio::test]
async fn linking_filters_while_the_writer_is_busy_withholds_the_token_and_pin() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let dashboard = board(&state).await;
    let cookie = admin(&state).await;
    let project = fixtures::project(pool, "branches", true).await;
    let filters = branch_filters(project.id, true);
    let mut writer = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
        .bind(serde_json::to_string(&filters).unwrap())
        .bind(dashboard)
        .execute(&mut *writer)
        .await
        .unwrap();

    // With no protected sources this edit leaves the access revision alone.
    let mut pending = std::pin::pin!(create(&state, &cookie, dashboard, json!({})));
    assert!(
        tokio::time::timeout(Duration::from_millis(50), &mut pending)
            .await
            .is_err()
    );
    writer.commit().await.unwrap();
    let sent = pending.await;
    assert!(sent.status.is_client_error());
    assert!(sent.body.get("token").is_none());
    let saved = public_links::list(pool, Some(dashboard)).await.unwrap();
    assert!(saved.is_empty());
}

#[tokio::test]
async fn a_pin_committed_after_the_edit_check_prevents_linking_the_board() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (maker, _) = signed_in(pool, "maker@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(pool, "branches", true).await.id;
    let folder = fixtures::folder(pool, "Branches", 0).await.id;
    for channel in ["public", "alert", "report"] {
        let filters = branch_filters(project, false);
        let board = fixtures::dashboard_with_filters(pool, folder, filters).await;
        let widget = fixtures::sql_widget(pool, board.id, project, "SELECT 1").await;
        let revision = trash::access_revision(pool).await.unwrap();
        let edit = dashboards::DashboardInput {
            title: "Linked".into(),
            description: String::new(),
            filters: branch_filters(project, true),
        };
        assert!(
            !locks::of_dashboard(pool, board.id)
                .await
                .unwrap()
                .has_pins()
        );
        match channel {
            "public" => test_support::locks::public_link(pool, board.id, maker.id).await,
            "alert" => test_support::locks::alert_on(pool, widget.id, maker.id).await,
            _ => test_support::locks::schedule_on(pool, board.id, maker.id).await,
        }
        let saved = edit
            .update_on(pool, &board, folder, revision, |_| true)
            .await;
        assert!(matches!(saved, Err(StoreError::Conflict)), "{channel}");
        assert_eq!(dashboards::get(pool, board.id).await.unwrap(), board);
        assert!(
            locks::of_dashboard(pool, board.id)
                .await
                .unwrap()
                .has_pins()
        );
    }
}

#[tokio::test]
async fn losing_admin_while_waiting_for_the_writer_preserves_existing_links() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let dashboard = board(&state).await;
    let cookie = admin(&state).await;
    let viewer = test_support::roles::role(pool, "Reader", &[], &[]).await;
    let request = api_request(Method::GET, "/", Some(&cookie), None);
    let AdminAccess(access) = AdminAccess::from_request_parts(&mut request.into_parts().0, &state)
        .await
        .unwrap();
    let stamp = access.admin_stamp().unwrap();
    let maker = access.user.id;
    let filters = PublicFilters::default();
    let first = stored_id("first");
    let second = stored_id("second");
    let link = public_links::create_authorized(pool, dashboard, &first, &filters, maker, &stamp)
        .await
        .unwrap()
        .unwrap();

    let mut writer = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    sqlx::query("UPDATE user_roles SET role_id = ? WHERE user_id = ?")
        .bind(viewer)
        .bind(maker)
        .execute(&mut *writer)
        .await
        .unwrap();
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(&mut *writer)
        .await
        .unwrap();
    let mut create = std::pin::pin!(public_links::create_authorized(
        pool, dashboard, &second, &filters, maker, &stamp
    ));
    let mut delete = std::pin::pin!(public_links::delete_authorized(pool, link.id, &stamp));
    tokio::select! {
        _ = &mut create => panic!("creation bypassed the writer"),
        _ = &mut delete => panic!("deletion bypassed the writer"),
        _ = tokio::time::sleep(Duration::from_millis(50)) => {}
    }
    writer.commit().await.unwrap();
    let (created, deleted) = tokio::join!(create, delete);
    assert!(matches!(created, Err(StoreError::Conflict)));
    assert!(matches!(deleted, Err(StoreError::Conflict)));
    assert_eq!(public_links::list(pool, None).await.unwrap(), [link]);
    assert!(
        public_links::find_by_hash(pool, &first)
            .await
            .unwrap()
            .is_some()
    );
}

#[tokio::test]
async fn activation_before_the_first_chunk_withholds_token_and_listings() {
    let (_dir, state) = test_support::state().await.unwrap();
    let dashboard = board(&state).await;
    let cookie = admin(&state).await;
    let router = crate::routes::router(state.clone());
    let uri = format!("/api/v1/admin/dashboards/{dashboard}/public-links");
    let request = api_request(
        Method::POST,
        &uri,
        Some(&cookie),
        Some(json!({"filters": {}})),
    );
    let created = router.clone().oneshot(request).await.unwrap();
    assert_eq!(created.status(), StatusCode::CREATED);
    let mut responses = vec![created];
    for suffix in [String::new(), format!("?dashboard_id={dashboard}")] {
        let uri = format!("/api/v1/admin/public-links{suffix}");
        let request = api_request(Method::GET, &uri, Some(&cookie), None);
        let listed = router.clone().oneshot(request).await.unwrap();
        assert_eq!(listed.status(), StatusCode::OK);
        responses.push(listed);
    }
    assert_eq!(
        public_links::list(&state.pool, None).await.unwrap().len(),
        1
    );
    sqlx::query(
        "INSERT INTO field_sources (project_id, source_revision) SELECT id, 1 FROM projects",
    )
    .execute(&state.pool)
    .await
    .unwrap();
    assert!(
        public_links::list(&state.pool, None)
            .await
            .unwrap()
            .is_empty()
    );
    for response in responses {
        assert_eq!(
            response.headers()[header::CACHE_CONTROL],
            "private, no-store"
        );
        let mut data = response.into_body().into_data_stream();
        assert!(data.next().await.unwrap().is_err());
        assert!(data.next().await.is_none());
    }
}
