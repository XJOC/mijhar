use super::tests::{get, outcome};
use crate::query::slot::Slots;
use crate::test_support::roles::{holder, role};
use bi_store::repos::roles::{self, RoleDatabase, RoleGrants, RoleInput};
use std::sync::Arc;
use tokio::sync::Notify;

use axum::http::{Method, StatusCode, header};
use bi_store::models::Role;
use tower::ServiceExt;

use crate::test_support::{self, api_request, fixtures, signed_in};

#[tokio::test]
async fn labels_are_private() {
    let (_dir, state) = test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let (_, cookie) = signed_in(&state.pool, "a@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    let uri = format!("/api/v1/projects/{}/labels", project.id);
    let request = api_request(Method::GET, &uri, Some(&cookie), None);
    let response = crate::routes::router(state).oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response
            .headers()
            .get(header::CACHE_CONTROL)
            .and_then(|v| v.to_str().ok()),
        Some("private, no-store")
    );
}

tokio::task_local! { static WAITING: Arc<Notify>; }

pub(super) fn waiting() {
    let _ = WAITING.try_with(|signal| signal.notify_one());
}

const ROWS: &str = "tables/orders/rows?page=1&per_page=50";
const CSV: &str = "tables/orders/export.csv";

async fn queued(path: &str, logout: bool) {
    let (_dir, mut state) = test_support::state().await.unwrap();
    state.slots = Slots::new(1);
    let slot = state.slots.take().await.unwrap();
    let pool = &state.pool;
    let id = fixtures::project(pool, "alpha", true).await.id;
    let readers = role(pool, "Readers", &[], &[id]).await;
    let (_, cookie) = holder(pool, "v@example.com", readers).await;
    let uri = format!("/api/v1/projects/{id}/{path}");
    let signal = Arc::new(Notify::new());
    let request = WAITING.scope(signal.clone(), get(&state, &cookie, &uri));
    tokio::pin!(request);
    tokio::select! {
        _ = signal.notified() => (),
        _ = &mut request => panic!("request skipped slot"),
    }
    let expected = if logout {
        sqlx::query("DELETE FROM sessions")
            .execute(pool)
            .await
            .unwrap();
        (StatusCode::UNAUTHORIZED, "unauthenticated")
    } else {
        for databases in [
            vec![],
            vec![RoleDatabase {
                project_id: id,
                builder_only: false,
            }],
        ] {
            let input = RoleInput {
                name: "Readers".into(),
                grants: RoleGrants {
                    folders: vec![],
                    databases,
                },
            };
            roles::update(pool, readers, &input).await.unwrap();
        }
        (StatusCode::FORBIDDEN, "forbidden")
    };
    drop(slot);
    assert_eq!(outcome(&request.await), expected);
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn restored_grant_does_not_resume_rows() {
    queued(ROWS, false).await;
}

#[tokio::test]
async fn logout_cancels_queued_csv() {
    queued(CSV, true).await;
}

#[tokio::test]
async fn selected_scope_cannot_browse() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let id = fixtures::project(pool, "alpha", true).await.id;
    let readers = role(pool, "Readers", &[], &[id]).await;
    let (_, cookie) = holder(pool, "v@example.com", readers).await;
    sqlx::query("UPDATE role_projects SET builder_only=1 WHERE role_id=?")
        .bind(readers)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO field_sources (project_id,source_revision) VALUES (?,1)")
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(r#"INSERT INTO role_field_scopes VALUES (?, ?, 'selected', '[{"name":"orders","columns":["total"]}]')"#).bind(readers).bind(id).execute(pool).await.unwrap();
    for path in ["schema", "labels", ROWS, CSV] {
        let sent = get(&state, &cookie, &format!("/api/v1/projects/{id}/{path}")).await;
        assert_eq!(outcome(&sent), (StatusCode::FORBIDDEN, "forbidden"));
    }
}

async fn advance(state: &crate::state::AppState) {
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(&state.pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn a_pending_labels_body_is_stopped_after_headers() {
    let (_dir, state) = test_support::state().await.unwrap();
    let id = fixtures::project(&state.pool, "alpha", true).await.id;
    let (_, cookie) = signed_in(&state.pool, "a@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    let uri = format!("/api/v1/projects/{id}/labels");
    let request = api_request(Method::GET, &uri, Some(&cookie), None);
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    advance(&state).await;
    assert!(
        axum::body::to_bytes(response.into_body(), 1024)
            .await
            .is_err()
    );
}

#[tokio::test]
async fn only_complete_pages_count_as_visits() {
    use super::{BrowserAccess, deliver, json_response};
    use axum::extract::FromRequestParts;
    use bi_store::repos::recent_views;
    use futures_util::StreamExt;

    let (_dir, state) = test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "orders", true).await;
    let readers = role(&state.pool, "Readers", &[], &[project.id]).await;
    let (user, cookie) = holder(&state.pool, "reader@example.com", readers).await;
    let target = format!("{}/orders", project.id);
    for step in 0..=3 {
        let request = api_request(Method::GET, "/", Some(&cookie), None);
        let access = BrowserAccess::from_request_parts(&mut request.into_parts().0, &state)
            .await
            .unwrap();
        let page = json_response(vec!["[1,".into(), "2]".into()]);
        if step == 0 {
            advance(&state).await;
        }
        let result = deliver(state.clone(), access, page, Some(target.clone())).await;
        if step == 0 {
            assert!(matches!(result, Err(crate::error::AppError::Forbidden)));
        } else {
            let mut body = result.unwrap().into_body().into_data_stream();
            assert_eq!(body.next().await.unwrap().unwrap(), "[1,");
            if step == 1 {
                advance(&state).await;
                assert!(body.next().await.unwrap().is_err());
            } else {
                assert_eq!(body.next().await.unwrap().unwrap(), "2]");
                assert!(
                    recent_views::list(&state.pool, user.id)
                        .await
                        .unwrap()
                        .is_empty()
                );
                if step == 2 {
                    advance(&state).await;
                }
                assert!(body.next().await.is_none());
            }
        }
        let visits = recent_views::list(&state.pool, user.id).await.unwrap();
        assert_eq!(visits.len(), usize::from(step == 3));
        if step == 3 {
            assert_eq!(visits[0].kind, recent_views::Kind::Table);
            assert_eq!(visits[0].target, target);
        }
    }
}

#[tokio::test]
async fn a_delayed_completion_cannot_record_a_visit_under_a_new_revision() {
    use bi_store::repos::recent_views;

    let (_dir, state) = test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "orders", true).await;
    let readers = role(&state.pool, "Readers", &[], &[project.id]).await;
    let (user, _) = holder(&state.pool, "reader@example.com", readers).await;
    let target = format!("{}/orders", project.id);

    let pending = super::pending_visit(state.clone(), user.id, target.clone())
        .await
        .unwrap();
    advance(&state).await;
    pending.await;
    assert!(
        recent_views::list(&state.pool, user.id)
            .await
            .unwrap()
            .is_empty()
    );

    let current = super::pending_visit(state.clone(), user.id, target.clone())
        .await
        .unwrap();
    current.await;
    let visits = recent_views::list(&state.pool, user.id).await.unwrap();
    assert_eq!(visits.len(), 1);
    assert_eq!(visits[0].target, target);
}

#[tokio::test]
async fn missing_and_forbidden_projects_leave_no_visit() {
    use crate::routes::me::note_view;
    use bi_store::repos::recent_views::{self, Kind};

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let project = fixtures::project(pool, "private", true).await;
    let (viewer, _) = signed_in(pool, "viewer@example.com", Role::Viewer, 3600)
        .await
        .unwrap();
    note_view(
        &state,
        viewer.id,
        Kind::Table,
        &format!("{}/orders", project.id),
    )
    .await;
    assert!(
        recent_views::list(pool, viewer.id)
            .await
            .unwrap()
            .is_empty()
    );

    // Admin access isolates the existence check from the grant check.
    let (admin, _) = signed_in(pool, "admin@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    let missing = project.id + 1;
    note_view(&state, admin.id, Kind::Table, &format!("{missing}/orders")).await;
    assert!(recent_views::list(pool, admin.id).await.unwrap().is_empty());
}
