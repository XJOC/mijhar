use std::time::Duration;

use axum::extract::FromRequestParts;
use axum::http::Method;
use bi_store::StoreError;
use bi_store::repos::reports;

use super::body::ScheduleDraft;
use super::field_tests::{save, setup};
use crate::auth::AdminAccess;
use crate::test_support::api_request;

#[tokio::test]
async fn logout_while_waiting_for_writer_prevents_all_schedule_changes() {
    let (_dir, state, cookie, draft, safe, _) = setup().await;
    let pool = &state.pool;
    let id = save(&state, &cookie, &safe).await;
    let before = reports::get(pool, id).await.unwrap();
    let recipients = reports::recipients(pool, id).await.unwrap();
    let request = api_request(Method::POST, "/api/v1/admin/schedules", Some(&cookie), None);
    let AdminAccess(access) = AdminAccess::from_request_parts(&mut request.into_parts().0, &state)
        .await
        .unwrap();
    let stamp = access.admin_stamp().unwrap();
    let draft: ScheduleDraft = serde_json::from_value(draft).unwrap();
    let mut input = draft
        .check_rule(&state, crate::dates::now())
        .await
        .unwrap()
        .input;
    input.recipients = vec![access.user.id];

    let mut writer = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    let removed = sqlx::query("DELETE FROM sessions WHERE user_id = ?")
        .bind(access.user.id)
        .execute(&mut *writer)
        .await
        .unwrap();
    assert_eq!(removed.rows_affected(), 1);
    access.recheck(pool).await.unwrap();
    let pending = reports::update_authorized(pool, id, &input, &stamp);
    tokio::pin!(pending);
    assert!(
        tokio::time::timeout(Duration::from_millis(50), &mut pending)
            .await
            .is_err()
    );
    writer.commit().await.unwrap();
    assert!(matches!(pending.await, Err(StoreError::Conflict)));
    assert!(matches!(
        reports::create_authorized(pool, &input, access.user.id, &stamp).await,
        Err(StoreError::Conflict)
    ));
    assert!(matches!(
        reports::delete_authorized(pool, id, &stamp).await,
        Err(StoreError::Conflict)
    ));
    assert_eq!(reports::count(pool).await.unwrap(), 1);
    assert_eq!(reports::get(pool, id).await.unwrap(), before);
    assert_eq!(reports::recipients(pool, id).await.unwrap(), recipients);
}

#[tokio::test]
async fn active_admin_can_replace_and_delete_a_schedule() {
    use crate::test_support::call;
    use axum::http::StatusCode;

    let (_dir, state, cookie, draft, safe, _) = setup().await;
    let id = save(&state, &cookie, &safe).await;
    let path = format!("/api/v1/admin/schedules/{id}");
    let dashboard = draft["dashboard_id"].as_i64().unwrap();
    let recipient = draft["recipients"][0].as_i64().unwrap();
    let updated = call(&state, Method::PUT, &path, &cookie, Some(draft))
        .await
        .unwrap();
    assert_eq!(updated.status, StatusCode::OK);
    assert_eq!(
        reports::get(&state.pool, id).await.unwrap().dashboard_id,
        dashboard
    );
    let recipients = reports::recipients(&state.pool, id).await.unwrap();
    assert_eq!(recipients.len(), 1);
    assert_eq!(recipients[0].user_id, recipient);
    let deleted = call(&state, Method::DELETE, &path, &cookie, None)
        .await
        .unwrap();
    assert_eq!(deleted.status, StatusCode::NO_CONTENT);
    assert_eq!(reports::count(&state.pool).await.unwrap(), 0);
    assert!(
        reports::recipients(&state.pool, id)
            .await
            .unwrap()
            .is_empty()
    );
}
