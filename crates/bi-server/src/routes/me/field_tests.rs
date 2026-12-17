use axum::extract::{FromRequestParts, State};
use axum::http::{Method, StatusCode, header};
use bi_store::models::Role;
use bi_store::repos::{favorites, recent_views};
use tower::ServiceExt;

use super::tests::{RECENT, boards, favorite_uri, recent};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::routes::input::PathParams;
use crate::state::AppState;
use crate::test_support::{self, api_request, call, fixtures, signed_in};

async fn protected_board(state: &AppState, count: usize) -> (i64, String, Vec<i64>, i64, i64) {
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "viewer@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_, folder, ids) = boards(state, count).await;
    fixtures::grant_folder(pool, viewer.id, folder).await;
    let source = fixtures::project(pool, "protected", true).await;
    let filter = fixtures::values_filter("city", source.id, "SELECT 1");
    let hidden = fixtures::dashboard_with_filters(pool, folder, vec![filter])
        .await
        .id;
    sqlx::query("INSERT INTO field_sources(project_id, source_revision) VALUES (?, 1)")
        .bind(source.id)
        .execute(pool)
        .await
        .unwrap();
    (viewer.id, cookie, ids, hidden, source.id)
}

#[tokio::test]
async fn protected_favorites_do_not_consume_visible_slots() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie, ids, hidden, _) = protected_board(&state, 51).await;
    favorites::add(pool, user, hidden).await.unwrap();
    for id in &ids[..49] {
        favorites::add(pool, user, *id).await.unwrap();
    }
    for (id, status) in [
        (hidden, StatusCode::FORBIDDEN),
        (ids[49], StatusCode::NO_CONTENT),
        (ids[50], StatusCode::UNPROCESSABLE_ENTITY),
    ] {
        let sent = call(&state, Method::PUT, &favorite_uri(id), &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, status);
    }
}

#[tokio::test]
async fn protected_visits_neither_update_history_nor_consume_visible_slots() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie, ids, hidden, source) = protected_board(&state, 9).await;
    let kind = recent_views::Kind::Dashboard;
    super::note_view(&state, user, kind, &hidden.to_string()).await;
    super::note_view(
        &state,
        user,
        recent_views::Kind::Table,
        &format!("{source}/private"),
    )
    .await;
    assert!(recent_views::list(pool, user).await.unwrap().is_empty());

    // Simulate older history from a wider grant, with the hidden board newest.
    for id in &ids[..8] {
        recent_views::record(pool, user, kind, &id.to_string())
            .await
            .unwrap();
    }
    sqlx::query("INSERT INTO recent_views VALUES (?, 'dashboard', ?, '2099-01-01 00:00:00')")
        .bind(user)
        .bind(hidden.to_string())
        .execute(pool)
        .await
        .unwrap();
    let list = recent(&state, &cookie).await;
    let rows = list.as_array().unwrap();
    assert_eq!(rows.len(), 8);
    assert!(rows.iter().all(|row| row["id"] != hidden));
    super::note_view(&state, user, kind, &ids[8].to_string()).await;
    let stored = recent_views::list(pool, user).await.unwrap();
    assert_eq!(stored.len(), 8);
    assert!(stored.iter().all(|row| row.target != hidden.to_string()));
    assert!(stored.iter().any(|row| row.target == ids[8].to_string()));
}

#[tokio::test]
async fn eligible_admin_can_favorite_and_revisit_a_protected_dashboard() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, _, _, id, _) = protected_board(&state, 0).await;
    let (admin, cookie) = signed_in(&state.pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let sent = call(&state, Method::PUT, &favorite_uri(id), &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    super::note_view(
        &state,
        admin.id,
        recent_views::Kind::Dashboard,
        &id.to_string(),
    )
    .await;
    assert_eq!(recent(&state, &cookie).await[0]["id"], id);
}

#[tokio::test]
async fn revocation_blocks_the_pending_recent_body() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (viewer, cookie) = signed_in(&state.pool, "viewer@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_, folder, ids) = boards(&state, 1).await;
    fixtures::grant_folder(&state.pool, viewer.id, folder).await;
    super::note_view(
        &state,
        viewer.id,
        recent_views::Kind::Dashboard,
        &ids[0].to_string(),
    )
    .await;
    assert_eq!(recent(&state, &cookie).await[0]["id"], ids[0]);

    let request = api_request(Method::GET, RECENT, Some(&cookie), None);
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "private, no-store"
    );
    fixtures::revoke_folder(&state.pool, viewer.id, folder).await;
    assert!(
        axum::body::to_bytes(response.into_body(), 4096)
            .await
            .is_err()
    );
}

#[tokio::test]
async fn stale_requests_cannot_deliver_history_or_change_favorites() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, cookie) = signed_in(&state.pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (_, _, ids) = boards(&state, 2).await;
    favorites::add(&state.pool, user.id, ids[0]).await.unwrap();
    for (method, uri) in [
        (Method::GET, RECENT.to_owned()),
        (Method::PUT, favorite_uri(ids[1])),
        (Method::DELETE, favorite_uri(ids[0])),
    ] {
        let request = api_request(method.clone(), &uri, Some(&cookie), None);
        let access = BrowserAccess::from_request_parts(&mut request.into_parts().0, &state)
            .await
            .unwrap();
        sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
            .execute(&state.pool)
            .await
            .unwrap();
        let app = State(state.clone());
        let result = match method {
            Method::PUT => super::add_favorite(access, app, PathParams(ids[1])).await,
            Method::DELETE => super::remove_favorite(access, app, PathParams(ids[0])).await,
            _ => super::recent(access, app).await,
        };
        assert!(matches!(result, Err(AppError::Forbidden)));
        assert_eq!(
            favorites::ids(&state.pool, user.id).await.unwrap(),
            [ids[0]].into()
        );
    }
}

#[tokio::test]
async fn favorite_responses_are_private() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, cookie) = signed_in(&state.pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (_, _, ids) = boards(&state, 1).await;
    for method in [Method::PUT, Method::DELETE] {
        let request = api_request(method, &favorite_uri(ids[0]), Some(&cookie), None);
        let response = crate::routes::router(state.clone())
            .oneshot(request)
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::NO_CONTENT);
        assert_eq!(
            response.headers()[header::CACHE_CONTROL],
            "private, no-store"
        );
    }
}
