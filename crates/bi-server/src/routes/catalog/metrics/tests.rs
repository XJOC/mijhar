mod world;

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use serde_json::json;

use self::world::World;
use super::*;
use crate::test_support::{call, signed_in};

#[tokio::test]
async fn two_concurrent_confirmations_can_publish_only_one_revision() {
    let w = World::new().await;
    let check = w.assessment().await;
    let id = check.issue(&w.state, &w.browser, &w.draft()).await.unwrap();
    let confirm = || check.publish(&w.state, &w.browser, &id, w.draft());
    let (first, second) = tokio::join!(confirm(), confirm());
    assert_ne!(first.is_ok(), second.is_ok());
    assert_eq!(first.and(second).unwrap_err().code(), "conflict");
    let saved = w.metrics().await;
    assert_eq!(saved.len(), 1);
    assert_eq!(saved[0].revision, 1);
}

#[tokio::test]
async fn a_change_during_calculation_prevents_both_issue_and_publication() {
    let w = World::new().await;
    let check = w.assessment().await;
    let id = check.issue(&w.state, &w.browser, &w.draft()).await.unwrap();
    sqlx::query("UPDATE questions_all SET title = 'Edited' WHERE folder_id IS NOT NULL")
        .execute(&w.state.pool)
        .await
        .unwrap();
    assert!(check.issue(&w.state, &w.browser, &w.draft()).await.is_err());
    assert!(
        check
            .publish(&w.state, &w.browser, &id, w.draft())
            .await
            .is_err()
    );
    assert!(w.metrics().await.is_empty());
}

#[tokio::test]
async fn new_calculation_cannot_reuse_a_review_with_different_totals() {
    let w = World::new().await;
    let mut check = w.assessment().await;
    let id = check.issue(&w.state, &w.browser, &w.draft()).await.unwrap();
    check.unplaced = Some((None, Some("0".into()), None));
    assert!(
        check
            .publish(&w.state, &w.browser, &id, w.draft())
            .await
            .is_err()
    );
    assert!(w.metrics().await.is_empty());
}

#[tokio::test]
async fn a_non_admin_cannot_probe_drafts_or_other_boards() {
    let w = World::new().await;
    let (_, cookie) = signed_in(&w.state.pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let url = format!(
        "/api/v1/catalog/metrics?model_id={}&folder_id=1",
        w.model_id
    );
    let list = call(&w.state, Method::GET, &url, &cookie, None)
        .await
        .unwrap();
    assert_eq!(list.status, StatusCode::NOT_FOUND);
    assert_eq!(list.body, json!({"code":"not_found"}));
    for action in ["preview", "apply"] {
        let path = format!("/api/v1/catalog/metrics/{action}");
        let reply = call(&w.state, Method::POST, &path, &cookie, Some(json!({})))
            .await
            .unwrap();
        assert_eq!(reply.status, StatusCode::FORBIDDEN);
    }
}

#[tokio::test]
async fn neither_a_partial_list_nor_an_equal_count_with_a_changed_branch_is_reviewed() {
    let mut w = World::new().await;
    let draft = w.placed().await;
    let mut check = w.review_for(&draft).await;
    let second = check.uses.pop().unwrap();
    assert!(check.issue(&w.state, &w.browser, &draft).await.is_err());
    let widget = second.widget_id;
    check.uses.push(second);
    let id = check.issue(&w.state, &w.browser, &draft).await.unwrap();
    let mut recalculated = w.review_for(&draft).await;
    recalculated.uses[1].after = Some("10599".into());
    recalculated.uses[1].delta = Some("-601".into());
    let copy = serde_json::from_value(serde_json::to_value(&draft).unwrap()).unwrap();
    let result = recalculated.publish(&w.state, &w.browser, &id, copy).await;
    assert_eq!(result.unwrap_err().code(), "conflict");
    sqlx::query("UPDATE metric_uses SET bindings_json = ? WHERE widget_id = ?")
        .bind(r#"{"branch_field":"city","branch_value":"Jeddah"}"#)
        .bind(widget)
        .execute(&w.state.pool)
        .await
        .unwrap();
    w.browser = w.browser.after_write(&w.state.pool).await.unwrap();
    let changed = w.review_for(&draft).await;
    assert_ne!(changed.snapshot, check.snapshot);
    assert!(
        changed
            .publish(&w.state, &w.browser, &id, draft)
            .await
            .is_err()
    );
    assert_eq!(w.metrics().await[0].revision, 1);
}

#[tokio::test]
async fn two_reviewed_boards_switch_together_and_a_competing_review_cannot_win() {
    let mut w = World::new().await;
    let draft = w.placed().await;
    let check = w.review_for(&draft).await;
    let a = check.issue(&w.state, &w.browser, &draft).await.unwrap();
    let b = check.issue(&w.state, &w.browser, &draft).await.unwrap();
    let copy = serde_json::from_value(serde_json::to_value(&draft).unwrap()).unwrap();
    let (first, second) = tokio::join!(
        check.publish(&w.state, &w.browser, &a, draft),
        check.publish(&w.state, &w.browser, &b, copy)
    );
    assert_ne!(first.is_ok(), second.is_ok());
    let (saved, _) = first.or(second).unwrap();
    assert_eq!(saved.revision, 2);
    assert_eq!(saved.formula.discounts.as_deref(), Some("discounts"));
    let mut conn = w.state.pool.acquire().await.unwrap();
    assert_eq!(check.uses.len(), 2);
    for item in check.uses {
        let link = catalog::metric_use_in(&mut conn, item.widget_id)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(
            catalog::metric_in(&mut conn, link.metric_id).await.unwrap(),
            saved
        );
    }
}

#[tokio::test]
async fn a_trashed_board_cannot_silently_drop_out_of_the_review() {
    let mut w = World::new().await;
    let draft = w.placed().await;
    sqlx::query("UPDATE dashboards_all SET trashed_at = datetime('now') WHERE title = 'Branches'")
        .execute(&w.state.pool)
        .await
        .unwrap();
    let mut tx = w.state.pool.begin().await.unwrap();
    let result = Snapshot::read(&mut tx, &draft, dates::now(), w.state.config.utc_offset).await;
    assert!(matches!(result, Err(AppError::Conflict)));
}

#[tokio::test]
async fn reapproval_keeps_both_boards_without_running_the_withdrawn_formula() {
    let mut w = World::new().await;
    let mut draft = w.placed().await;
    let mut tx = w.state.pool.begin().await.unwrap();
    catalog::stop_metric_in(&mut tx, draft.id.unwrap(), draft.revision)
        .await
        .unwrap();
    let now = dates::now();
    let offset = w.state.config.utc_offset;
    assert!(Snapshot::read(&mut tx, &draft, now, offset).await.is_err());
    draft.revision += 1;
    let pending = Snapshot::read(&mut tx, &draft, now, offset).await.unwrap();
    assert!(pending.previous.is_none());
    assert_eq!(pending.placements.len(), 2);
    draft.formula.unit = "halala".into();
    assert!(Snapshot::read(&mut tx, &draft, now, offset).await.is_err());
}
