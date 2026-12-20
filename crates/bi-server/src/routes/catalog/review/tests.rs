use std::time::Duration;

use axum::extract::FromRequestParts;
use axum::http::Method;
use bi_store::models::Role;
use bi_store::repos::{sessions, trash, users};
use serde_json::json;
use sqlx::types::chrono::Utc;

use super::*;
use crate::test_support::{self, api_request, call, roles, signed_in};

const DISCARD: &str = "/api/v1/catalog/discard";

#[tokio::test]
async fn changed_draft_or_impact_cannot_authorize_publication() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (browser, _) = admin(&state).await;
    let mut draft = metric();
    let impact = ("source-v1", [(7, "all", "18000"), (8, "branch", "10600")]);
    let id = preview(&state, &browser, Draft::Metric(&draft), &impact).await;
    let mut tx = writer(&state, &browser).await;

    draft.formula.discounts = None;
    let changed = consume(&mut tx, &browser, &id, Draft::Metric(&draft), &impact).await;
    assert_eq!(changed.unwrap_err().code(), "conflict");
    let draft = metric();
    let mut moved = impact;
    moved.1[1].0 = 9;
    let mut recalculated = impact;
    recalculated.1[1].2 = "10599";
    for stale in [moved, recalculated, ("source-v2", impact.1)] {
        let result = consume(&mut tx, &browser, &id, Draft::Metric(&draft), &stale).await;
        assert_eq!(result.unwrap_err().code(), "conflict");
    }
    let wrong_kind = consume(&mut tx, &browser, &id, Draft::Model(&model(1)), &impact).await;
    assert_eq!(wrong_kind.unwrap_err().code(), "conflict");
    consume(&mut tx, &browser, &id, Draft::Metric(&draft), &impact)
        .await
        .unwrap();
    tx.commit().await.unwrap();
}

fn metric() -> MetricDraft {
    serde_json::from_value(json!({
        "id": 2, "revision": 1, "model_id": 3, "name": "Monthly net sales",
        "formula": {"unit":"riyal", "gross":"g", "returns":"r", "discounts":"d"}
    }))
    .unwrap()
}

fn model(fields: usize) -> ModelDraft {
    let fields: Vec<_> = (0..fields)
        .map(|n| {
            json!({
                "column": format!("city_{n}"), "label": format!("City {n}"),
                "description": "Destination", "meaning": "dimension"
            })
        })
        .collect();
    serde_json::from_value(json!({
        "question_id": 4, "project_id": 1, "folder_id": 5, "revision": 0,
        "name": "Shipments", "description": "Completed", "grain": "Shipment", "fields": fields
    }))
    .unwrap()
}

async fn access(state: &AppState, cookie: &str) -> BrowserAccess {
    let req = api_request(Method::POST, DISCARD, Some(cookie), None);
    BrowserAccess::from_request_parts(&mut req.into_parts().0, state)
        .await
        .unwrap()
}

async fn admin(state: &AppState) -> (BrowserAccess, String) {
    let (_, cookie) = signed_in(&state.pool, "admin@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    (access(state, &cookie).await, cookie)
}

async fn writer(state: &AppState, browser: &BrowserAccess) -> Transaction<'static, Sqlite> {
    let revision = trash::access_revision(&state.pool).await.unwrap();
    begin(state, browser, revision).await.unwrap()
}

async fn preview(
    state: &AppState,
    browser: &BrowserAccess,
    draft: Draft<'_>,
    semantic: &impl Serialize,
) -> String {
    let mut tx = writer(state, browser).await;
    let id = issue(&mut tx, browser, draft, semantic).await.unwrap();
    tx.commit().await.unwrap();
    id
}

#[tokio::test]
async fn rollback_keeps_the_review_but_only_one_writer_can_commit_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (browser, _) = admin(&state).await;
    let draft = model(2);
    let stamp = ("shipments", "city", "quantity");
    let id = preview(&state, &browser, Draft::Model(&draft), &stamp).await;
    let mut tx = writer(&state, &browser).await;
    consume(&mut tx, &browser, &id, Draft::Model(&draft), &stamp)
        .await
        .unwrap();
    tx.rollback().await.unwrap();

    let publish = || async {
        let mut tx = writer(&state, &browser).await;
        let result = consume(&mut tx, &browser, &id, Draft::Model(&draft), &stamp).await;
        if result.is_ok() {
            tx.commit().await.unwrap();
        }
        result
    };
    let (first, second) = tokio::join!(publish(), publish());
    assert_ne!(first.is_ok(), second.is_ok());
    assert_eq!(first.and(second).unwrap_err().code(), "conflict");
}

#[tokio::test]
async fn lock_changes_invalidate_both_the_pending_request_and_the_saved_review() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (browser, _) = admin(&state).await;
    let draft = metric();
    let revision = trash::access_revision(&state.pool).await.unwrap();
    let id = preview(&state, &browser, Draft::Metric(&draft), &42).await;
    sqlx::query("INSERT INTO field_lock_revision VALUES(NULL)")
        .execute(&state.pool)
        .await
        .unwrap();
    assert!(matches!(
        begin(&state, &browser, revision).await,
        Err(AppError::Store(StoreError::Conflict))
    ));
    let mut tx = writer(&state, &browser).await;
    let result = consume(&mut tx, &browser, &id, Draft::Metric(&draft), &42).await;
    assert_eq!(result.unwrap_err().code(), "conflict");
}

#[tokio::test]
async fn demotion_and_logout_revoke_approval_under_the_writer_lock() {
    let (_dir, state) = test_support::state().await.unwrap();
    let role = roles::role(&state.pool, "Authors", &[], &[]).await;
    let (browser, cookie) = admin(&state).await;
    let draft = metric();
    let id = preview(&state, &browser, Draft::Metric(&draft), &42).await;
    users::update(&state.pool, browser.user.id, role, true)
        .await
        .unwrap();
    let revision = trash::access_revision(&state.pool).await.unwrap();
    assert!(begin(&state, &browser, revision).await.is_err());
    let viewer = access(&state, &cookie).await;
    assert!(matches!(
        begin(&state, &viewer, revision).await,
        Err(AppError::Forbidden)
    ));
    let result = call(&state, Method::POST, DISCARD, &cookie, Some(json!({})))
        .await
        .unwrap();
    assert_eq!(result.status, StatusCode::FORBIDDEN);

    users::update(&state.pool, browser.user.id, browser.user.role_id, true)
        .await
        .unwrap();
    let restored = access(&state, &cookie).await;
    let revision = trash::access_revision(&state.pool).await.unwrap();
    assert!(begin(&state, &browser, revision).await.is_err());
    let mut tx = writer(&state, &restored).await;
    let stale = consume(&mut tx, &restored, &id, Draft::Metric(&draft), &42).await;
    assert_eq!(stale.unwrap_err().code(), "conflict");
    tx.rollback().await.unwrap();
    sessions::delete(&state.pool, &restored.review_owner().unwrap())
        .await
        .unwrap();
    assert!(begin(&state, &restored, revision).await.is_err());
}

#[tokio::test]
async fn discard_is_private_to_the_reviewing_session_and_catalog() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (browser, cookie) = admin(&state).await;
    sessions::create(
        &state.pool,
        &crate::auth::stored_id("other"),
        browser.user.id,
        Utc::now().naive_utc() + Duration::from_secs(600),
    )
    .await
    .unwrap();
    let other_cookie = "mijhar_session=other";
    let other = access(&state, other_cookie).await;
    let draft = model(1);
    let id = preview(&state, &browser, Draft::Model(&draft), &123).await;
    let mut tx = writer(&state, &other).await;
    let result = consume(&mut tx, &other, &id, Draft::Model(&draft), &123).await;
    assert_eq!(result.unwrap_err().code(), "conflict");
    tx.rollback().await.unwrap();

    for (path, session) in [
        (DISCARD, other_cookie),
        ("/api/v1/admin/edits/discard", cookie.as_str()),
    ] {
        let body = Some(json!({"review_id": id}));
        let reply = call(&state, Method::POST, path, session, body)
            .await
            .unwrap();
        assert_eq!(reply.status, StatusCode::NO_CONTENT);
    }
    let mut tx = writer(&state, &browser).await;
    consume(&mut tx, &browser, &id, Draft::Model(&draft), &123)
        .await
        .unwrap();
    tx.rollback().await.unwrap();

    for _ in 0..2 {
        let body = Some(json!({"review_id": id}));
        let reply = call(&state, Method::POST, DISCARD, &cookie, body)
            .await
            .unwrap();
        assert_eq!(reply.status, StatusCode::NO_CONTENT);
    }
    let mut tx = writer(&state, &browser).await;
    let result = consume(&mut tx, &browser, &id, Draft::Model(&draft), &123).await;
    assert_eq!(result.unwrap_err().code(), "conflict");
}

#[tokio::test]
async fn catalog_discard_preserves_applied_receipts_and_pending_edits() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (browser, cookie) = admin(&state).await;
    let draft = metric();
    let id = preview(&state, &browser, Draft::Metric(&draft), &42).await;
    let edit = ReviewKey {
        user_id: browser.user.id,
        session_id: &browser.review_owner().unwrap(),
        id_hash: &crate::auth::stored_id(&id),
        request_hash: "pending edit",
    };
    let mut tx = writer(&state, &browser).await;
    edit_reviews::issue(&mut tx, &edit, "edit state")
        .await
        .unwrap();
    consume(&mut tx, &browser, &id, Draft::Metric(&draft), &42)
        .await
        .unwrap();
    tx.commit().await.unwrap();

    let body = Some(json!({"review_id": id}));
    let reply = call(&state, Method::POST, DISCARD, &cookie, body)
        .await
        .unwrap();
    assert_eq!(reply.status, StatusCode::NO_CONTENT);
    let mut tx = writer(&state, &browser).await;
    assert!(!edit_reviews::find(&mut tx, &edit).await.unwrap().applied);
    let receipt = Approval::check(&mut tx, &browser, &id, Draft::Metric(&draft), &42)
        .await
        .unwrap();
    let saved = edit_reviews::find(&mut tx, &receipt.key()).await.unwrap();
    assert!(saved.applied);
}

#[tokio::test]
async fn discard_requires_same_origin_and_only_a_valid_id() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, cookie) = admin(&state).await;
    for body in [
        json!({"review_id": ""}),
        json!({"review_id": "a".repeat(65)}),
        json!({"review_id": "g".repeat(64)}),
        json!({"review_id": "a".repeat(64), "user_id": 1}),
    ] {
        let reply = call(&state, Method::POST, DISCARD, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(reply.status, StatusCode::UNPROCESSABLE_ENTITY);
    }
    let body = Some(json!({"review_id": "a".repeat(64)}));
    let mut request = api_request(Method::POST, DISCARD, Some(&cookie), body);
    request.headers_mut().remove(axum::http::header::ORIGIN);
    let reply = test_support::send(&state, request).await.unwrap();
    assert_eq!(reply.status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn expired_receipts_are_reclaimed_and_store_no_draft_or_result() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (browser, _) = admin(&state).await;
    let draft = metric();
    let evidence = "private total";
    let mut tx = writer(&state, &browser).await;
    let mut ids = std::collections::HashSet::new();
    let started = Utc::now().timestamp();
    for _ in 0..16 {
        let id = issue(&mut tx, &browser, Draft::Metric(&draft), &evidence)
            .await
            .unwrap();
        assert!(ids.insert(id));
    }
    let full = issue(&mut tx, &browser, Draft::Metric(&draft), &evidence).await;
    assert_eq!(full.unwrap_err().code(), "conflict");
    let receipts: String = sqlx::query_scalar("SELECT edit_reviews_json FROM sessions")
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    assert!(!receipts.contains(evidence));
    assert!(!receipts.contains(&draft.name));
    assert!(ids.iter().all(|id| !receipts.contains(id)));
    let rows: serde_json::Value = serde_json::from_str(&receipts).unwrap();
    let expires = rows[0]["expires_at"].as_i64().unwrap();
    assert!((started + 600..=Utc::now().timestamp() + 600).contains(&expires));
    let id = ids.iter().next().unwrap();
    sqlx::query(
        "UPDATE sessions SET edit_reviews_json = (SELECT json_group_array(
         json_set(value, '$.expires_at', 0)) FROM json_each(edit_reviews_json))",
    )
    .execute(&mut *tx)
    .await
    .unwrap();
    let expired = consume(&mut tx, &browser, id, Draft::Metric(&draft), &evidence).await;
    assert_eq!(expired.unwrap_err().code(), "conflict");
    issue(&mut tx, &browser, Draft::Metric(&draft), &evidence)
        .await
        .unwrap();
}

#[test]
fn request_limits_count_fields_and_encoded_bytes() {
    let mut draft = model(200);
    assert!(Draft::Model(&draft).request_hash().is_ok());
    draft.fields.extend(model(1).fields);
    assert!(matches!(
        Draft::Model(&draft).request_hash(),
        Err(AppError::InvalidInput)
    ));
    let mut draft = metric();
    let size = serde_json::to_vec(&draft).unwrap().len();
    draft.name.push_str(&"a".repeat(65_536 - size));
    assert!(Draft::Metric(&draft).request_hash().is_ok());
    draft.name.push('a');
    assert!(matches!(
        Draft::Metric(&draft).request_hash(),
        Err(AppError::InvalidInput)
    ));
}
