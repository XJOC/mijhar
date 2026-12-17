use axum::extract::FromRequestParts;
use bi_store::StoreError;

use super::*;
use crate::auth::AdminAccess;
use crate::routes::admin::alerts::draft::check_draft;
use crate::test_support::api_request;

#[tokio::test]
async fn logout_while_waiting_for_writer_blocks_all_alert_changes() {
    let (_dir, state, cookie, _, open, _) = mixed().await;
    let pool = &state.pool;
    let made = create(&state, &cookie, open.clone()).await;
    assert_eq!(made.status, StatusCode::CREATED);
    let id = made.body["id"].as_i64().unwrap();
    let (other, _) = signed_in(pool, "other@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let before = alerts::list(pool, None).await.unwrap();
    let recipients = alerts::recipients(pool, id).await.unwrap();
    let request = api_request(Method::POST, ROOT, Some(&cookie), None);
    let AdminAccess(access) = AdminAccess::from_request_parts(&mut request.into_parts().0, &state)
        .await
        .unwrap();
    let stamp = access.admin_stamp().unwrap();
    let draft = serde_json::from_value(open).unwrap();
    let mut input = check_draft(&state, draft, crate::dates::now())
        .await
        .unwrap()
        .input;
    input.name = "Changed".into();
    input.recipients = vec![other.id];

    let mut writer = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    sqlx::query("DELETE FROM sessions WHERE user_id = ?")
        .bind(access.user.id)
        .execute(&mut *writer)
        .await
        .unwrap();
    let attempts = async {
        tokio::join!(
            alerts::create_authorized(pool, &input, access.user.id, &stamp),
            alerts::update_authorized(pool, id, &input, &stamp),
            alerts::delete_authorized(pool, id, &stamp),
        )
    };
    tokio::pin!(attempts);
    assert!(
        timeout(Duration::from_millis(50), &mut attempts)
            .await
            .is_err()
    );
    writer.commit().await.unwrap();
    let (created, updated, deleted) = attempts.await;
    assert!(matches!(created, Err(StoreError::Conflict)));
    assert!(matches!(updated, Err(StoreError::Conflict)));
    assert!(matches!(deleted, Err(StoreError::Conflict)));
    assert_eq!(alerts::list(pool, None).await.unwrap(), before);
    assert_eq!(alerts::recipients(pool, id).await.unwrap(), recipients);
}

#[tokio::test]
async fn current_admin_can_create_replace_recipients_and_delete() {
    let (_dir, state, cookie, _, mut open, _) = mixed().await;
    let pool = &state.pool;
    let (other, _) = signed_in(pool, "other@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let made = create(&state, &cookie, open.clone()).await;
    assert_eq!(made.status, StatusCode::CREATED);
    let id = made.body["id"].as_i64().unwrap();
    let uri = format!("{ROOT}/{id}");
    let original = alerts::get(pool, id).await.unwrap();
    assert_eq!(
        alerts::recipients(pool, id).await.unwrap()[0].user_id,
        original.created_by
    );
    open["name"] = json!("Changed");
    open["recipients"] = json!([other.id]);
    let updated = send(&state, Method::PUT, &uri, &cookie, Some(open)).await;
    assert_eq!(updated.status, StatusCode::OK);
    assert_eq!(updated.body["name"], "Changed");
    assert_eq!(alerts::get(pool, id).await.unwrap().name, "Changed");
    let recipients = alerts::recipients(pool, id).await.unwrap();
    assert_eq!(recipients.len(), 1);
    assert_eq!(recipients[0].user_id, other.id);
    let deleted = send(&state, Method::DELETE, &uri, &cookie, None).await;
    assert_eq!(deleted.status, StatusCode::NO_CONTENT);
    assert!(matches!(
        alerts::get(pool, id).await,
        Err(StoreError::NotFound)
    ));
    assert!(alerts::recipients(pool, id).await.unwrap().is_empty());
}

#[tokio::test]
async fn logout_before_first_chunk_blocks_recipient_details() {
    use axum::extract::State;
    use futures_util::StreamExt;

    use crate::routes::admin::alerts::get;
    use crate::routes::input::PathParams;

    let (_dir, state, cookie, _, open, _) = mixed().await;
    let made = create(&state, &cookie, open).await;
    assert_eq!(made.status, StatusCode::CREATED);
    let id = made.body["id"].as_i64().unwrap();
    let request = api_request(Method::GET, &format!("{ROOT}/{id}"), Some(&cookie), None);
    let admin = AdminAccess::from_request_parts(&mut request.into_parts().0, &state)
        .await
        .unwrap();
    let user_id = admin.0.user.id;
    let pool = state.pool.clone();
    let response = get(admin, State(state), PathParams(id)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    sqlx::query("DELETE FROM sessions WHERE user_id = ?")
        .bind(user_id)
        .execute(&pool)
        .await
        .unwrap();
    let mut chunks = response.into_body().into_data_stream();
    assert!(chunks.next().await.unwrap().is_err());
    assert!(chunks.next().await.is_none());
}
