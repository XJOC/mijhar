use axum::extract::FromRequestParts;
use axum::http::Method;
use bi_store::StoreError;
use bi_store::models::Role;
use bi_store::repos::{sessions::AdminStamp, users};
use sqlx::Executor;

use super::{AdminAccess, BrowserAccess, session};
use crate::error::AppError;
use crate::state::AppState;
use crate::test_support::{self, api_request, roles, signed_in};

async fn extract(state: &AppState, cookie: &str) -> Result<AdminAccess, AppError> {
    let request = api_request(Method::GET, "/", Some(cookie), None);
    AdminAccess::from_request_parts(&mut request.into_parts().0, state).await
}

async fn check_writer(state: &AppState, stamp: &AdminStamp) -> Result<(), StoreError> {
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    let result = stamp.require(&mut tx).await;
    tx.rollback().await.unwrap();
    result
}

#[tokio::test]
async fn restored_scope_invalidates_only_the_pending_request() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    pool.execute(
        "INSERT INTO projects(id,name,slug,db_name,env_url_key) VALUES(1,'A','a','a','A_URL');
         INSERT INTO roles(id,name) VALUES(10,'Readers');
         INSERT INTO role_projects(role_id,project_id,builder_only) VALUES(10,1,1);
         INSERT INTO field_sources VALUES(1,1,0);
         INSERT INTO role_field_scopes VALUES(10,1,'all',NULL)",
    )
    .await
    .unwrap();
    let AdminAccess(access) = extract(&state, &cookie).await.unwrap();
    pool.execute("INSERT INTO field_lock_revision VALUES(NULL)")
        .await
        .unwrap();
    check_writer(&state, &access.admin_stamp().unwrap())
        .await
        .unwrap();

    let mut writer = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    writer
        .execute(
            "DELETE FROM role_field_scopes WHERE role_id=10 AND project_id=1;
         INSERT INTO role_field_scopes VALUES(10,1,'all',NULL)",
        )
        .await
        .unwrap();
    writer.commit().await.unwrap();

    let stale = access.admin_stamp().unwrap();
    assert!(matches!(
        check_writer(&state, &stale).await,
        Err(StoreError::Conflict)
    ));
    assert!(matches!(
        access.recheck(pool).await,
        Err(AppError::Forbidden)
    ));
    let AdminAccess(fresh) = extract(&state, &cookie).await.unwrap();
    check_writer(&state, &fresh.admin_stamp().unwrap())
        .await
        .unwrap();
}

#[tokio::test]
async fn active_demoted_user_cannot_extract_or_authorize_an_admin_write() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let viewer = roles::role(pool, "Readers", &[], &[]).await;
    let (user, cookie) = signed_in(pool, "admin@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    let AdminAccess(access) = extract(&state, &cookie).await.unwrap();
    let stamp = access.admin_stamp().unwrap();
    users::update(pool, user.id, viewer, true).await.unwrap();

    assert!(matches!(
        check_writer(&state, &stamp).await,
        Err(StoreError::Conflict)
    ));
    assert!(matches!(
        extract(&state, &cookie).await,
        Err(AppError::Forbidden)
    ));
    let request = api_request(Method::GET, "/", Some(&cookie), None);
    let browser = BrowserAccess::from_request_parts(&mut request.into_parts().0, &state)
        .await
        .unwrap();
    assert_eq!(browser.user.id, user.id);
    assert!(matches!(browser.admin_stamp(), Err(AppError::Forbidden)));
}

#[tokio::test]
async fn logout_invalidates_the_original_session_even_with_another_admin_login() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "admin@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    let AdminAccess(access) = extract(&state, &cookie).await.unwrap();
    let stamp = access.admin_stamp().unwrap();
    let other = session::start(pool, user.id).await.unwrap();
    let other_cookie = format!("{}={}", other.name(), other.value());
    let AdminAccess(other_access) = extract(&state, &other_cookie).await.unwrap();
    let request = api_request(Method::GET, "/", Some(&cookie), None);
    let jar = axum_extra::extract::cookie::CookieJar::from_headers(request.headers());
    let _ = session::end(pool, jar).await.unwrap();

    assert!(matches!(
        check_writer(&state, &stamp).await,
        Err(StoreError::Conflict)
    ));
    assert!(matches!(
        access.recheck(pool).await,
        Err(AppError::Unauthenticated)
    ));
    check_writer(&state, &other_access.admin_stamp().unwrap())
        .await
        .unwrap();
}
