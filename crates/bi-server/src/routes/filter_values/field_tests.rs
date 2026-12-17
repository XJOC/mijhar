use super::super::BrowserAccess;
use super::*;
use crate::query::slot::Slots;
use crate::test_support::api_request;
use axum::extract::FromRequestParts;
use axum::http::header;
use tower::ServiceExt;

async fn protect(pool: &SqlitePool, project: i64) {
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(project)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn protected_second_database_hides_filter_names_and_warm_values() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "viewer@example.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let board = board(pool, "SELECT 1", true).await;
    fixtures::sql_widget(pool, board.dashboard, board.alpha, "SELECT 2").await;
    fixtures::grant_folder(pool, viewer.id, board.folder).await;
    prefill(&state, &viewer, board.dashboard, "city").await;
    assert_eq!(
        values(&state, &cookie, board.dashboard, "city")
            .await
            .status,
        StatusCode::OK
    );

    protect(pool, board.beta).await;
    for name in ["city", "day", "missing"] {
        let sent = values(&state, &cookie, board.dashboard, name).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert_eq!(sent.body, json!({"code":"forbidden"}));
    }
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn protected_widget_blocks_an_ordinary_list_and_admin_bypasses_cache() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "viewer@example.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (admin, admin_cookie) = signed_in(pool, "admin@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    let board = board(pool, "SELECT 1", false).await;
    fixtures::grant_folder(pool, viewer.id, board.folder).await;
    fixtures::sql_widget(pool, board.dashboard, board.beta, "SELECT 2").await;
    prefill(&state, &viewer, board.dashboard, "city").await;
    protect(pool, board.beta).await;

    let denied = values(&state, &cookie, board.dashboard, "city").await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    assert!(fixtures::query_logs(pool).await.is_empty());
    prefill(&state, &admin, board.dashboard, "city").await;
    let allowed = values(&state, &admin_cookie, board.dashboard, "city").await;
    assert_eq!(allowed.status, REACHED_THE_ENGINE);
    assert_eq!(allowed.body, json!({"code":"source_not_configured"}));
}

#[tokio::test]
async fn restoring_access_while_queued_does_not_resume_the_query() {
    let (_dir, mut state) = test_support::state().await.unwrap();
    state.slots = Slots::new(1);
    let slot = state.slots.take().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "viewer@example.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let board = board(pool, "SELECT 1", true).await;
    fixtures::grant_folder(pool, viewer.id, board.folder).await;
    let request = api_request(Method::GET, "/", Some(&cookie), None);
    let access = BrowserAccess::from_request_parts(&mut request.into_parts().0, &state)
        .await
        .unwrap();
    let target = Target::open(&state, &access.user, board.dashboard, "city")
        .await
        .unwrap();
    let run = target.run(&state, access, "city");
    tokio::pin!(run);
    tokio::select! {
        biased;
        _ = &mut run => panic!("query skipped its slot"),
        _ = std::future::ready(()) => (),
    }
    fixtures::revoke_folder(pool, viewer.id, board.folder).await;
    fixtures::grant_folder(pool, viewer.id, board.folder).await;
    drop(slot);
    assert!(matches!(run.await, Err(crate::error::AppError::Forbidden)));
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn protection_after_headers_stops_a_pending_cached_body() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "viewer@example.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let board = board(pool, "SELECT 1", true).await;
    fixtures::grant_folder(pool, viewer.id, board.folder).await;
    prefill(&state, &viewer, board.dashboard, "city").await;
    let uri = format!("/api/v1/dashboards/{}/filters/city/values", board.dashboard);
    let request = api_request(Method::GET, &uri, Some(&cookie), None);
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "private, no-store"
    );
    protect(pool, board.beta).await;
    assert!(
        axum::body::to_bytes(response.into_body(), 1024)
            .await
            .is_err()
    );
}

#[tokio::test]
async fn authorized_protected_result_is_not_saved() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin, _) = signed_in(pool, "admin@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    let board = board(pool, "SELECT 1", true).await;
    protect(pool, board.beta).await;
    let target = Target::open(&state, &admin, board.dashboard, "city")
        .await
        .unwrap();
    let output = Output {
        chunks: vec![b"[[1]]".to_vec()],
        rows: 1,
        truncated: false,
    };
    let chunks = target.chunks(&state, "city", output);
    assert_eq!(chunks.concat(), b"[[1]]");
    assert!(!cached(&state, &target, "city"));
}

#[tokio::test]
async fn late_lists_cannot_cross_source_sql_or_protection_changes() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin, cookie) = signed_in(pool, "admin@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    let board = board(pool, "SELECT 1", false).await;
    let open = || Target::open(&state, &admin, board.dashboard, "city");
    let late = |target: &Target| {
        target.chunks(
            &state,
            "city",
            Output {
                chunks: vec![br#"{"rows":[["old"]]}"#.to_vec()],
                rows: 1,
                truncated: false,
            },
        )
    };
    let read = || values(&state, &cookie, board.dashboard, "city");
    let mut previous = open().await.unwrap();
    late(&previous);
    for sql in ["SELECT 1", "SELECT 2"] {
        assert!(cached(&state, &previous, "city"));
        dashboards::update(
            pool,
            board.dashboard,
            board.folder,
            &dashboards::DashboardInput {
                title: "D".into(),
                description: String::new(),
                filters: vec![
                    fixtures::values_filter("city", board.beta, sql),
                    fixtures::text_filter("day"),
                ],
            },
        )
        .await
        .unwrap();
        state.cache.forget_dashboard(board.dashboard);
        assert!(!cached(&state, &previous, "city"));
        late(&previous);
        assert_eq!(read().await.status, REACHED_THE_ENGINE);
        previous = open().await.unwrap();
        late(&previous);
        assert_eq!(read().await.body["rows"], json!([["old"]]));
    }
    protect(pool, board.alpha).await;
    late(&previous);
    assert_eq!(read().await.status, REACHED_THE_ENGINE);
}
