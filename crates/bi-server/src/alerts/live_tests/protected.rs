use std::cell::Cell;
use std::sync::Arc;

use super::*;
use crate::alerts::measure::{Channel, revision};
use crate::alerts::tests::fields::READS;
use crate::error::AppError;
use crate::mail;
use crate::schedule::tick;
use crate::test_support::cards;

const FIRST: &str = "2026-12-09 10:00:00";
const RETRY: &str = "2026-12-09 10:10:00";
const NEXT: &str = "2026-12-09 11:00:00";

async fn draft(w: &World, widget: i64, action: &str) -> StatusCode {
    let body = json!({
        "widget_id": widget, "name": "Orders", "value": {}, "op": "gt", "limit": "50",
        "filters": { "upto": ["100"] }, "frequency": "hourly", "hour": null,
        "repeat": "once", "recipients": [w.viewer.id],
    });
    call(
        &w.state,
        Method::POST,
        &format!("/api/v1/admin/alerts/{action}"),
        &w.admin_cookie,
        Some(body),
    )
    .await
    .unwrap()
    .status
}

async fn pending_retry(w: &mut World) -> Alert {
    let card = counting(w).await;
    assert_eq!(draft(w, card.id, "test").await, StatusCode::NO_CONTENT);
    assert_eq!(w.mail().len(), 1);
    assert_eq!(w.mail()[0].to, ["a@x.com"]);
    assert_eq!(READS.with(Cell::get), 1);

    let alert = w
        .alert(card.id, |a| {
            a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into());
        })
        .await;
    let busy = FakeSmtp::start(Behaviour {
        busy: true,
        ..Behaviour::default()
    })
    .await
    .unwrap();
    Arc::make_mut(&mut w.state.config).mail = Some(busy.config());
    tick(&w.state, at(FIRST)).await;
    Arc::make_mut(&mut w.state.config).mail = Some(w.smtp.config());
    assert!(busy.connections() > 0);
    assert!(busy.messages().is_empty());
    assert_eq!(READS.with(Cell::get), 2);
    let pending = w.get(alert.id).await;
    assert_eq!(pending.last_error_code.as_deref(), Some("smtp_unavailable"));
    assert_eq!(pending.retry_at, Some(at(RETRY)));
    let due = alerts::due(&w.state.pool, at(RETRY), 10).await.unwrap();
    assert_eq!(due.len(), 1);
    assert!(due[0].retry && due[0].id == alert.id);
    pending
}

async fn assert_stopped(w: &World, id: i64) {
    let state = &w.state;
    let paused = w.get(id).await;
    assert!(paused.paused_at.is_some());
    assert_eq!(
        (paused.next_check_at, paused.retry_at, paused.retry_attempt),
        (None, None, 0)
    );
    assert!(
        !alerts::claim(&state.pool, id, at(RETRY), at(NEXT))
            .await
            .unwrap()
    );
    tick(state, at(RETRY)).await;
    tick(state, at(NEXT)).await;
    let turn = state.mail_turn.take().await.unwrap();
    let config = state.config.mail.as_ref().unwrap();
    for trigger in [Trigger::Retry, Trigger::Scheduled] {
        assert!(matches!(
            check(state, config, &turn, id, trigger, at(NEXT)).await,
            Err(AppError::Forbidden)
        ));
    }
    assert_eq!(w.get(id).await, paused);
    assert!(w.kinds(id).await.is_empty());
}

fn prepared_mail(w: &World) -> (mail::Target, mail::Content) {
    let target = mail::Target {
        user_id: w.viewer.id,
        name: w.viewer.name.clone(),
        email: "v@x.com".into(),
    };
    let content = mail::Content {
        subject: "Orders".into(),
        html: "100".into(),
        text: "100".into(),
        unsubscribe_url: "https://example.invalid/leave".into(),
    };
    (target, content)
}

async fn assert_routes_hidden(w: &World, pending: &Alert) {
    for action in ["preview", "test"] {
        assert_eq!(
            draft(w, pending.widget_id, action).await,
            StatusCode::NOT_FOUND
        );
    }
    let uri = format!("/api/v1/admin/alerts/{}/check", pending.id);
    let manual = call(&w.state, Method::POST, &uri, &w.admin_cookie, None)
        .await
        .unwrap();
    assert_eq!(manual.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_protected_sibling_cancels_a_due_retry_and_prepared_mail_even_after_removal() {
    // SENT would replace SMTP with a successful delivery.
    READS
        .scope(Cell::new(0), async {
            let mut w = world().await;
            let pending = pending_retry(&mut w).await;
            let pool = &w.state.pool;
            let other = fixtures::project(pool, "other", true).await;
            sqlx::query("INSERT INTO field_sources(project_id,source_revision) VALUES (?,1)")
                .bind(other.id)
                .execute(pool)
                .await
                .unwrap();
            let channel = Channel::open(
                &w.state,
                pending.dashboard_id,
                Some(&pending),
                revision(&w.state).await.unwrap(),
            )
            .await
            .unwrap();
            let (target, content) = prepared_mail(&w);
            let config = w.state.config.mail.as_ref().unwrap();
            let deliver = || channel.deliver(&w.state, config, &target, &content);
            assert_eq!(deliver().await.unwrap().sent, 1);
            let connections = w.smtp.connections();
            let messages = w.mail();
            assert!(connections > 0);
            READS.with(|count| count.set(0));

            let sibling =
                cards::widget_of(pool, pending.dashboard_id, other.id, ChartType::Kpi).await;
            assert_routes_hidden(&w, &pending).await;
            assert_stopped(&w, pending.id).await;
            assert!(matches!(deliver().await, Err(AppError::Forbidden)));

            bi_store::repos::widgets::delete(pool, sibling.id)
                .await
                .unwrap();
            assert!(
                crate::rbac::content::unprotected_dashboard(pool, pending.dashboard_id)
                    .await
                    .unwrap()
            );
            assert_stopped(&w, pending.id).await;
            assert!(matches!(deliver().await, Err(AppError::Forbidden)));
            assert_eq!(READS.with(Cell::get), 0);
            assert_eq!(w.smtp.connections(), connections);
            assert_eq!(w.mail(), messages);
        })
        .await;
}
