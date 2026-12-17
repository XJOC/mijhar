use super::{LINK, World, all, protect};
use crate::test_support::{api_request, roles};
use axum::body::to_bytes;
use axum::http::{Method, StatusCode};
use serde_json::{Value, json};
use tower::ServiceExt;

#[tokio::test]
async fn delayed_issue_body_cannot_match_a_restored_grant_with_identical_policy() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let role = roles::role(pool, "Writer", &[(w.folder, true)], &[w.db]).await;
    let (_, cookie) = roles::holder(pool, "late@example.test", role).await;
    protect(&w).await;
    all(&w, role).await;
    assert_eq!(w.put(role, w.policy()).await.status, StatusCode::NO_CONTENT);
    let policy = w.options(&cookie).await;

    // Keep the original HTTP response unread until the same selection is issued again.
    let body = json!({"revision":policy["revision"],"fields":[0,1]});
    let request = api_request(Method::POST, LINK, Some(&cookie), Some(body));
    let pending = crate::routes::router(w.state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(pending.status(), StatusCode::OK);
    let before = w.options(&cookie).await;
    assert!(before["grant"]["generation"].is_string());

    sqlx::query("DELETE FROM role_field_scopes WHERE role_id=?")
        .bind(role)
        .execute(pool)
        .await
        .unwrap();
    assert!(w.options(&cookie).await.is_null());
    all(&w, role).await;
    assert!(w.options(&cookie).await.is_null());
    assert_eq!(w.put(role, w.policy()).await.status, StatusCode::NO_CONTENT);
    let restored = w.options(&cookie).await;
    assert_eq!(restored["revision"], policy["revision"]);
    assert_eq!(restored["grant"], Value::Null);
    let fresh = w.issue(&cookie).await;

    let bytes = to_bytes(pending.into_body(), 4096).await.unwrap();
    let late: Value = serde_json::from_slice(&bytes).unwrap();
    let old = late["token"].as_str().unwrap();
    assert_eq!(late["generation"], before["grant"]["generation"]);
    let current = w.options(&cookie).await;
    assert!(current["grant"]["generation"].is_string());
    assert_ne!(current["grant"]["generation"], late["generation"]);
    assert!(!current.to_string().contains(old));
    assert_eq!(w.catalog(old).await.status, StatusCode::UNAUTHORIZED);
    assert_eq!(w.catalog(&fresh).await.status, StatusCode::OK);
}
