use super::*;
use crate::error::AppError;
use crate::mail::config::MailConfig;
use crate::reports::load;
use crate::test_support::{self, call, signed_in};
use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::reports::{Cadence, ReportInput, Weekdays};

async fn protect(pool: &sqlx::SqlitePool, project: i64) {
    sqlx::query("INSERT INTO field_sources(project_id, source_revision) VALUES (?, 1)")
        .bind(project)
        .execute(pool)
        .await
        .unwrap();
}

async fn schedule(
    pool: &sqlx::SqlitePool,
    user: i64,
    board: i64,
    hidden: Vec<i64>,
) -> stored::Report {
    let input = ReportInput {
        dashboard_id: board,
        name: "Private report".into(),
        cadence: Cadence::Weekly,
        weekdays: Weekdays::from_days(&[0]).unwrap(),
        month_day: None,
        hour: 8,
        filters: Default::default(),
        hidden_widgets: hidden,
        paused: false,
        next_run_at: at(DUE),
        recipients: vec![user],
    };
    stored::create(pool, &input, user).await.unwrap()
}

#[tokio::test]
async fn excluded_card_blocks_loading_and_every_trigger_before_a_run_opens() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let admin = fixtures::user(pool, "admin@example.test", "Admin", Role::Admin)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    let board = fixtures::dashboard(pool, folder, "Board").await.id;
    let main = fixtures::project(pool, "main", true).await.id;
    let other = fixtures::project(pool, "other", true).await.id;
    fixtures::widget(pool, board, main, "Shown", 0).await;
    let hidden = fixtures::widget(pool, board, other, "Hidden", 1).await.id;
    let report = schedule(pool, admin.id, board, vec![hidden]).await;
    assert_eq!(load(pool, board, &[hidden]).await.unwrap().cards.len(), 1);
    protect(pool, other).await;
    assert!(matches!(
        load(pool, board, &[hidden]).await,
        Err(AppError::Forbidden)
    ));
    for trigger in [RunTrigger::Retry, RunTrigger::Schedule, RunTrigger::Manual] {
        assert!(matches!(
            begin(&state, &report, trigger, at(DUE)).await,
            Err(AppError::Forbidden)
        ));
    }
    assert!(stored::runs(pool, report.id, 10).await.unwrap().is_empty());
}

#[tokio::test]
async fn changed_revision_while_waiting_drops_even_an_unprotected_run_without_retry() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let admin = fixtures::user(pool, "admin@example.test", "Admin", Role::Admin)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    let board = fixtures::dashboard(pool, folder, "Board").await.id;
    let project = fixtures::project(pool, "main", true).await.id;
    fixtures::widget(pool, board, project, "Shown", 0).await;
    let report = schedule(pool, admin.id, board, vec![]).await;
    let loaded = load(pool, board, &[]).await.unwrap();
    let run = begin(&state, &report, RunTrigger::Retry, at(DUE))
        .await
        .unwrap();
    sqlx::query("UPDATE field_state SET revision = revision + 2 WHERE id = 1")
        .execute(pool)
        .await
        .unwrap();
    assert!(matches!(
        loaded.recheck(pool).await,
        Err(AppError::Forbidden)
    ));
    let mail = MailConfig::parse(
        Some("smtp://mail.invalid"),
        None,
        None,
        Some("sender@example.test"),
    )
    .unwrap()
    .unwrap();
    let turn = state.mail_turn.take().await.unwrap();
    execute(
        &state,
        &mail,
        &turn,
        &report,
        (run, RunTrigger::Retry),
        at(DUE),
    )
    .await
    .unwrap();
    let result = &stored::runs(pool, report.id, 1).await.unwrap()[0];
    assert_eq!(result.error_code.as_deref(), Some("forbidden"));
    assert!(result.failed_widgets.is_empty());
    assert_eq!(result.sent_count, 0);
    assert_eq!(stored::get(pool, report.id).await.unwrap().retry_at, None);
}

#[tokio::test]
async fn protected_filter_hides_both_names_but_recipients_can_still_leave() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    let main = fixtures::project(pool, "main", true).await.id;
    let other = fixtures::project(pool, "other", true).await.id;
    let filter = fixtures::values_filter("region", other, "SELECT 1");
    let board = fixtures::dashboard_with_filters(pool, folder, vec![filter])
        .await
        .id;
    let card = fixtures::widget(pool, board, main, "Shown", 0).await;
    let report = schedule(pool, admin.id, board, vec![]).await;
    let input = AlertInput {
        widget_id: card.id,
        name: "Private alert".into(),
        value: bi_store::json_fields::AlertValue::Card(Default::default()),
        op: Op::Gt,
        limit: Some("1".into()),
        filters: Default::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: false,
        next_check_at: at(DUE),
        recipients: vec![admin.id],
    };
    let alert = alerts::create(pool, &input, admin.id).await.unwrap();
    protect(pool, other).await;
    assert!(matches!(
        load(pool, board, &[]).await,
        Err(AppError::Forbidden)
    ));
    for (kind, id) in [("alerts", alert.id), ("schedules", report.id)] {
        let uri = format!("/api/v1/{kind}/{id}/leave");
        let seen = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(seen.status, StatusCode::OK);
        assert_eq!(seen.body, serde_json::json!({"name": ""}));
        let left = call(&state, Method::POST, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(left.status, StatusCode::NO_CONTENT);
    }
    assert!(
        stored::recipients(pool, report.id).await.unwrap()[0]
            .left_at
            .is_some()
    );
    assert!(
        alerts::recipients(pool, alert.id).await.unwrap()[0]
            .left_at
            .is_some()
    );
}

#[tokio::test]
async fn delivery_rechecks_the_recipient_and_revision_before_each_message() {
    use crate::reports::run::check_recipient;
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let admin = fixtures::user(pool, "admin@example.test", "Admin", Role::Admin)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    let board = fixtures::dashboard(pool, folder, "Board").await.id;
    let project = fixtures::project(pool, "main", true).await.id;
    fixtures::widget(pool, board, project, "Shown", 0).await;
    let report = schedule(pool, admin.id, board, vec![]).await;
    let loaded = load(pool, board, &[]).await.unwrap();
    let target = crate::mail::Target {
        user_id: admin.id,
        name: admin.name,
        email: admin.email,
    };
    let check = || check_recipient(&state, &report, &loaded, &target);
    check().await.unwrap();
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(pool)
        .await
        .unwrap();
    assert!(matches!(check().await, Err(AppError::Forbidden)));
    stored::leave(pool, report.id, target.user_id)
        .await
        .unwrap();
    assert!(matches!(check().await, Err(AppError::RecipientForbidden)));
}
