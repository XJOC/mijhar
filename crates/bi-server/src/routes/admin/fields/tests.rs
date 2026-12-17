use axum::http::{Method, StatusCode, header};
use bi_store::models::Role;
use serde_json::{Value, json};
use tower::ServiceExt;

use crate::test_support::{self, api_request, call, fixtures, roles, send, signed_in};

#[tokio::test]
async fn unsupported_engine_precedes_catalog_and_review_lookup() {
    let (_dir, state) = test_support::state().await.unwrap();
    let id = fixtures::project(&state.pool, "unsupported", true).await.id;
    sqlx::query("UPDATE projects SET kind='postgres' WHERE id=?")
        .bind(id)
        .execute(&state.pool)
        .await
        .unwrap();
    let (_, cookie) = signed_in(&state.pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let path = format!("/api/v1/admin/projects/{id}/fields");
    let mut draft = json!({"roles":[],"revision":0});
    let preview = draft.clone();
    draft["review"] = json!("unused");
    draft["confirm_losses"] = json!(true);
    for (method, suffix, body) in [
        (Method::GET, "/catalog", None),
        (Method::POST, "/preview", Some(preview)),
        (Method::PUT, "", Some(draft)),
    ] {
        let sent = call(&state, method, &format!("{path}{suffix}"), &cookie, body)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(sent.body, json!({"code":"source_kind_unsupported"}));
    }
}

#[tokio::test]
async fn preview_requires_origin_and_a_bounded_closed_draft() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, cookie) = signed_in(&state.pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let request = |value: Value| {
        api_request(
            Method::POST,
            "/api/v1/admin/projects/1/fields/preview",
            Some(&cookie),
            Some(value),
        )
    };
    let mut missing = request(json!({}));
    missing.headers_mut().remove(header::ORIGIN);
    assert_eq!(
        send(&state, missing).await.unwrap().status,
        StatusCode::FORBIDDEN
    );
    for body in [
        json!({"revision":0,"roles":[],"audience":[]}),
        json!({"revision":0,"roles":[],"stamp":"fake"}),
        json!({"revision":0,"roles":[],"next":"a".repeat(256*1024)}),
    ] {
        let response = crate::routes::router(state.clone())
            .oneshot(request(body))
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(
            response.headers()[header::CACHE_CONTROL],
            "private, no-store"
        );
    }
}

#[tokio::test]
async fn revoke_offline_without_review_and_reject_replay() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let id = fixtures::project(pool, "offline", false).await.id;
    let role = roles::role(pool, "Readers", &[], &[id]).await;
    sqlx::query("INSERT INTO field_sources(project_id,source_revision) VALUES (?,1)")
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO role_field_scopes(role_id,project_id,mode) VALUES (?,?,'all')")
        .bind(role)
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    let (_, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let path = format!("/api/v1/admin/projects/{id}/fields");
    let settings = call(&state, Method::GET, &path, &cookie, None)
        .await
        .unwrap();
    assert_eq!(settings.status, StatusCode::OK);
    let revision = settings.body["revision"].as_i64().unwrap();
    let path = format!("{path}/revoke");
    for expected in [StatusCode::OK, StatusCode::CONFLICT] {
        let body = json!({"revision":revision,"role_id":role,"remove":"all"});
        let sent = call(&state, Method::POST, &path, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, expected);
        if expected == StatusCode::OK {
            assert!(sent.body["revision"].as_i64().unwrap() > revision);
        }
    }
    let remaining: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM role_projects WHERE role_id=? AND project_id=?")
            .bind(role)
            .bind(id)
            .fetch_one(pool)
            .await
            .unwrap();
    assert_eq!(remaining, 0);
}

#[tokio::test]
async fn receipt_refresh_cannot_follow_a_different_role_assignment() {
    use crate::auth::{BrowserAccess, stored_id};
    use crate::error::AppError;
    use axum::extract::FromRequestParts;

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let other = roles::role(pool, "Other readers", &[], &[]).await;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let (mut parts, _) =
        api_request(Method::GET, "/api/v1/auth/me", Some(&cookie), None).into_parts();
    let access = BrowserAccess::from_request_parts(&mut parts, &state)
        .await
        .unwrap();
    let raw = cookie.split_once('=').unwrap().1;
    assert!(access.review_owner().unwrap() == stored_id(raw));
    sqlx::query("UPDATE user_roles SET role_id=? WHERE user_id=?")
        .bind(other)
        .bind(user.id)
        .execute(pool)
        .await
        .unwrap();
    assert!(matches!(
        access.after_write(pool).await,
        Err(AppError::Forbidden)
    ));
}

async fn confirmation_body(state: &crate::state::AppState, id: i64, cookie: &str) -> Value {
    use super::model::{Assessment, Impact};

    let owner = crate::auth::stored_id(cookie.split_once('=').unwrap().1);
    let revision: i64 = sqlx::query_scalar("SELECT revision FROM field_state WHERE id=1")
        .fetch_one(&state.pool)
        .await
        .unwrap();
    let assessment = Assessment {
        impact: Impact {
            items: vec![],
            total: 0,
        },
        stamp: [1; 32],
    };
    let ticket = state
        .field_reviews
        .lock()
        .await
        .issue(&owner, id, None, &assessment)
        .unwrap();
    json!({"revision":revision,"roles":[],"review":ticket.review.unwrap(),"confirm_losses":true})
}

async fn wait_for_confirmation(
    limiter: &bi_engine::limits::QueryLimiter,
    mut pending: std::pin::Pin<&mut impl Future>,
) {
    use futures_util::FutureExt;
    use std::time::Duration;

    let mut slot = limiter.acquire().await.unwrap();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            tokio::select! {
                biased;
                _ = pending.as_mut() => panic!("confirmation skipped queue"),
                _ = tokio::task::yield_now()=>{}
            }
            // FIFO reserves the permit for the waiting PUT. Leave it unpolled.
            drop(slot);
            match tokio::task::unconstrained(limiter.acquire()).now_or_never() {
                Some(next) => slot = next.unwrap(),
                None => break,
            }
        }
    })
    .await
    .unwrap();
}

#[tokio::test]
async fn queued_put_distinguishes_stale_review_demotion_and_logout() {
    use bi_engine::limits::QueryLimiter;
    use std::sync::Arc;

    for (expected, code) in [
        (StatusCode::CONFLICT, "conflict"),
        (StatusCode::FORBIDDEN, "forbidden"),
        (StatusCode::UNAUTHORIZED, "unauthenticated"),
    ] {
        let (_dir, mut state) = test_support::state().await.unwrap();
        state.limiter = Arc::new(QueryLimiter::new(1));
        let pool = &state.pool;
        let id = fixtures::project(pool, "queued", true).await.id;
        sqlx::query("UPDATE projects SET env_url_key=NULL, db_host='generated', db_port=1, db_user='reader' WHERE id=?")
            .bind(id).execute(pool).await.unwrap();
        let reader = roles::role(pool, "Readers", &[], &[]).await;
        let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        let path = format!("/api/v1/admin/projects/{id}/fields");
        let body = confirmation_body(&state, id, &cookie).await;
        let pending = call(&state, Method::PUT, &path, &cookie, Some(body));
        tokio::pin!(pending);
        wait_for_confirmation(&state.limiter, pending.as_mut()).await;
        sqlx::query("UPDATE field_state SET revision=revision+1 WHERE id=1")
            .execute(pool)
            .await
            .unwrap();
        if expected == StatusCode::FORBIDDEN {
            sqlx::query("UPDATE user_roles SET role_id=? WHERE user_id=?")
                .bind(reader)
                .bind(admin.id)
                .execute(pool)
                .await
                .unwrap();
        } else if expected == StatusCode::UNAUTHORIZED {
            sqlx::query("DELETE FROM sessions WHERE user_id=?")
                .bind(admin.id)
                .execute(pool)
                .await
                .unwrap();
        }
        let sent = pending.await.unwrap();
        assert_eq!(sent.status, expected);
        assert_eq!(sent.body, json!({"code":code}));
        let markers: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM field_sources WHERE project_id=?")
                .bind(id)
                .fetch_one(pool)
                .await
                .unwrap();
        assert_eq!(markers, 0);
    }
}
