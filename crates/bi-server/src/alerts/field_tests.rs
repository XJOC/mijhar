use std::cell::Cell;

use super::*;
use crate::alerts::measure::{Channel, revision};
use crate::alerts::{Trigger, check, preview_draft, send_test};
use crate::error::AppError;
use crate::mail::{self, config::MailConfig};
use crate::routes::card::Card;

tokio::task_local! {
    pub(in crate::alerts) static READS: Cell<usize>;
}
tokio::task_local! {
    pub(in crate::alerts) static SENT: Cell<usize>;
}

fn config() -> MailConfig {
    MailConfig::parse(
        Some("smtp://127.0.0.1:1"),
        None,
        None,
        Some("test@example.invalid"),
    )
    .unwrap()
    .unwrap()
}

fn content() -> mail::Content {
    mail::Content {
        subject: "A".into(),
        html: String::new(),
        text: String::new(),
        unsubscribe_url: String::new(),
    }
}

async fn protect_other(state: &AppState, dashboard: i64, filter: bool) {
    let pool = &state.pool;
    let other = fixtures::project(pool, "other", true).await;
    if filter {
        let filters = serde_json::json!([{"name":"city","label":"City","kind":"text",
            "multiple":true,"allowed_values":[],
            "values_query":{"project_id":other.id,"sql":"SELECT 2"}}]);
        sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
            .bind(filters.to_string())
            .bind(dashboard)
            .execute(pool)
            .await
            .unwrap();
    } else {
        cards::widget_of(pool, dashboard, other.id, ChartType::Kpi).await;
    }
    let initial = revision(state).await.unwrap();
    sqlx::query("INSERT INTO field_sources(project_id,source_revision) VALUES (?,1)")
        .bind(other.id)
        .execute(pool)
        .await
        .unwrap();
    assert!(revision(state).await.unwrap() > initial);
}

async fn assert_checks_blocked(state: &AppState, before: &Alert) {
    let pool = &state.pool;
    let now = at("2026-12-09 10:30:00");
    let turn = state.mail_turn.take().await.unwrap();
    let mail = config();
    for trigger in [Trigger::Scheduled, Trigger::Retry, Trigger::Manual] {
        assert!(matches!(
            check(state, &mail, &turn, before.id, trigger, now).await,
            Err(AppError::Forbidden)
        ));
    }
    assert_eq!(&alerts::get(pool, before.id).await.unwrap(), before);
    assert!(events(state, before.id).await.is_empty());
}

async fn check_paused_and_active(state: &AppState, id: i64, now: NaiveDateTime) {
    let pool = &state.pool;
    let paused = alerts::get(pool, id).await.unwrap();
    assert!(paused.paused_at.is_some());
    assert_eq!(
        (paused.next_check_at, paused.retry_at, paused.retry_attempt),
        (None, None, 0)
    );
    assert_checks_blocked(state, &paused).await;

    // Simulate a stale active job so the pause shortcut cannot hide a missing dashboard check.
    sqlx::query("UPDATE alerts SET paused_at = NULL, next_check_at = ?, retry_at = ?, retry_attempt = 1 WHERE id = ?")
        .bind(now).bind(now).bind(id).execute(pool).await.unwrap();
    let active = alerts::get(pool, id).await.unwrap();
    assert!(active.paused_at.is_none());
    assert_checks_blocked(state, &active).await;
}

async fn protected(filter: bool) {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin, cookie) = signed_in(pool, "a@example.invalid", Role::Admin, 3600)
        .await
        .unwrap();
    let (viewer, _) = signed_in(pool, "v@example.invalid", Role::Viewer, 3600)
        .await
        .unwrap();
    let alert = unconfigured(&state, admin.id, viewer.id).await;
    let card = Card::load(pool, alert.widget_id).await.unwrap();
    let now = at("2026-12-09 10:30:00");
    protect_other(&state, alert.dashboard_id, filter).await;
    check_paused_and_active(&state, alert.id, now).await;
    let mail = config();
    let input = AlertInput {
        widget_id: alert.widget_id,
        name: alert.name,
        value: alert.value,
        op: alert.op,
        limit: alert.limit,
        filters: alert.filters,
        frequency: alert.frequency,
        hour: None,
        repeat: alert.repeat,
        paused: false,
        next_check_at: now,
        recipients: vec![viewer.id],
    };
    let current = Card::load(pool, alert.widget_id).await.unwrap();
    let access = admin_access(&state, &cookie).await;
    for card in [&card, &current] {
        assert!(matches!(
            preview_draft(&state, &input, card, &admin.name, now).await,
            Err(AppError::Forbidden)
        ));
        assert!(matches!(
            send_test(&state, &mail, &input, card, &access, now).await,
            Err(AppError::Forbidden)
        ));
    }
    let logs: i64 = sqlx::query_scalar("SELECT count(*) FROM query_logs")
        .fetch_one(pool)
        .await
        .unwrap();
    assert_eq!(logs, 0);
}

#[tokio::test]
async fn another_card_or_filter_blocks_all_alert_paths_before_read_or_mail() {
    READS
        .scope(
            Cell::new(0),
            SENT.scope(Cell::new(0), async {
                protected(true).await;
                protected(false).await;
                assert_eq!(READS.with(Cell::get), 0);
                assert_eq!(SENT.with(Cell::get), 0);
            }),
        )
        .await;
}

#[tokio::test]
async fn revision_change_while_waiting_blocks_slot_and_late_delivery() {
    let (_dir, mut state) = test_support::state().await.unwrap();
    state.slots = crate::query::slot::Slots::new(1);
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "D").await;
    let channel = Channel::open(&state, dashboard.id, None, revision(&state).await.unwrap())
        .await
        .unwrap();
    let held = state.slots.take().await.unwrap();
    let mut waiting = std::pin::pin!(channel.slot(&state));
    std::future::poll_fn(|cx| {
        assert!(waiting.as_mut().poll(cx).is_pending());
        std::task::Poll::Ready(())
    })
    .await;
    let target = mail::Target {
        user_id: 1,
        name: "A".into(),
        email: "a@example.invalid".into(),
    };
    let content = content();
    SENT.scope(Cell::new(0), async {
        channel
            .deliver(&state, &config(), &target, &content)
            .await
            .unwrap();
        sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
            .execute(&state.pool)
            .await
            .unwrap();
        drop(held);
        assert!(matches!(waiting.await, Err(AppError::Forbidden)));
        assert!(matches!(
            channel.deliver(&state, &config(), &target, &content).await,
            Err(AppError::Forbidden)
        ));
        assert_eq!(SENT.with(Cell::get), 1);
    })
    .await;
}

#[tokio::test]
async fn a_board_made_private_after_the_read_sends_nothing_and_keeps_the_reason() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.invalid", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(pool, "branches", true).await.id;
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    let board = fixtures::dashboard(pool, folder, "Board").await.id;
    let channel = Channel::open(&state, board, None, revision(&state).await.unwrap())
        .await
        .unwrap();
    let access = admin_access(&state, &cookie).await;
    let target = mail::Target::for_admin(&access);
    let test_step = || channel.check_test_step(&state, &target, &access);
    test_step().await.unwrap();
    let linked = crate::query::unattended::branch_filters(project, true);
    sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
        .bind(serde_json::to_string(&linked).unwrap())
        .bind(board)
        .execute(pool)
        .await
        .unwrap();
    // Access is unchanged, so a saved alert can still record the refusal.
    channel.recheck(&state).await.unwrap();
    assert_eq!(test_step().await.unwrap_err().code(), "invalid_input");
    SENT.scope(Cell::new(0), async {
        let sent = channel
            .deliver(&state, &config(), &target, &content())
            .await;
        assert_eq!(sent.unwrap_err().code(), "invalid_input");
        assert_eq!(SENT.with(Cell::get), 0);
    })
    .await;
}

#[tokio::test]
async fn a_revision_change_at_check_save_preserves_the_newer_retry() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let admin = fixtures::user(pool, "admin@example.test", "Admin", Role::Admin)
        .await
        .unwrap();
    let project = fixtures::project(pool, "inactive", false).await;
    let alert = on_project(&state, project.id, admin.id, admin.id).await;
    // Force the interleaving after the channel check, before the retry update.
    sqlx::query(
        "CREATE TRIGGER change_access AFTER UPDATE OF last_checked_at ON alerts
         BEGIN
            UPDATE field_state SET revision = revision + 1 WHERE id = 1;
            UPDATE alerts SET retry_at = '2026-12-09 11:00:00', retry_attempt = 2
            WHERE id = NEW.id;
         END",
    )
    .execute(pool)
    .await
    .unwrap();
    let turn = state.mail_turn.take().await.unwrap();
    let now = at("2026-12-09 10:30:00");
    check(&state, &config(), &turn, alert.id, Trigger::Scheduled, now)
        .await
        .unwrap();
    let after = alerts::get(pool, alert.id).await.unwrap();
    assert_eq!(after.last_checked_at, Some(now));
    assert_eq!(after.retry_at, Some(at("2026-12-09 11:00:00")));
    assert_eq!(after.retry_attempt, 2);
}

async fn admin_access(state: &AppState, cookie: &str) -> crate::auth::BrowserAccess {
    use crate::auth::AdminAccess;
    use axum::extract::FromRequestParts;
    let request = test_support::api_request(
        axum::http::Method::POST,
        "/api/v1/admin/alerts/test",
        Some(cookie),
        None,
    );
    let AdminAccess(access) = AdminAccess::from_request_parts(&mut request.into_parts().0, state)
        .await
        .unwrap();
    access
}

#[tokio::test]
async fn logout_after_data_denies_the_draft_body() {
    use axum::http::{Method, StatusCode};

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.invalid", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    let board = fixtures::dashboard(pool, folder, "Board").await.id;
    let channel = Channel::open(&state, board, None, revision(&state).await.unwrap())
        .await
        .unwrap();
    let access = admin_access(&state, &cookie).await;
    let target = crate::mail::Target::for_admin(&access);
    let check = || channel.check_test_step(&state, &target, &access);
    check().await.unwrap();
    let logout = test_support::call(&state, Method::POST, "/api/v1/auth/logout", &cookie, None)
        .await
        .unwrap();
    assert_eq!(logout.status, StatusCode::NO_CONTENT);
    target.check_admin(pool).await.unwrap();
    assert!(matches!(check().await, Err(AppError::Unauthenticated)));
}
