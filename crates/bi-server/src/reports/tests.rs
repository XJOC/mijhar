//! The scheduler and a send where no project database is needed: a card
//! whose project cannot be reached or is not set up fails in a way the rules
//! say how to record. The sends that read real numbers are in `live_tests`.

use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::alerts::{self, AlertInput, Frequency, Op, Repeat};
use bi_store::repos::reports::{RunStatus, RunTrigger};
use bi_store::repos::{permissions, reports as stored};

use crate::reports::{begin, execute};
use crate::schedule::tick;
use crate::test_support::reports::{Db, World, at, world};

const DUE: &str = "2026-12-13 08:00:00";

/// A dashboard with a number card and a table card.
async fn two_cards(w: &World) -> i64 {
    let dashboard = w.dashboard(Vec::new()).await.id;
    for (kind, title) in [(ChartType::Kpi, "Revenue"), (ChartType::Table, "Orders")] {
        w.card(dashboard, kind, title, "SELECT 1", VisualConfig::default())
            .await;
    }
    dashboard
}

#[tokio::test]
async fn without_mail_a_tick_does_nothing_at_all() {
    let mut w = world(Db::Unconfigured, 2).await;
    let dashboard = two_cards(&w).await;
    let report = w.report(dashboard, DUE, |_| {}).await;
    let mut config = w.state.config.as_ref().clone();
    config.mail = None;
    w.state.config = std::sync::Arc::new(config);
    tick(&w.state, at("2026-12-13 08:30:00")).await;
    assert_eq!(w.get(report.id).await, report);
    assert!(w.runs(report.id).await.is_empty());
}

#[tokio::test]
async fn a_due_report_is_claimed_before_it_is_read_and_a_run_is_written() {
    let w = world(Db::Unconfigured, 2).await;
    let dashboard = two_cards(&w).await;
    let report = w.report(dashboard, DUE, |_| {}).await;
    let now = at("2026-12-13 08:00:30");
    tick(&w.state, now).await;

    let after = w.get(report.id).await;
    // Sunday 08:00 on a UTC clock, a week on, written before the send began.
    assert_eq!(after.next_run_at, Some(at("2026-12-20 08:00:00")));
    let runs = w.runs(report.id).await;
    assert_eq!(runs.len(), 1);
    let run = &runs[0];
    assert_eq!(
        (run.trigger, run.status),
        (RunTrigger::Schedule, RunStatus::Failed)
    );
    assert_eq!(run.error_code.as_deref(), Some("report_all_cards_failed"));
    assert_eq!(run.failed_widgets.len(), 2);
    assert!(
        run.failed_widgets
            .iter()
            .all(|f| f.code == "source_not_configured")
    );
    assert_eq!((run.sent_count, run.recipient_count), (0, 2));
    assert_eq!(run.started_at, now);
    assert!(run.finished_at.is_some());
    // The settings must change first: not worth trying again.
    assert_eq!((after.retry_at, after.retry_attempt), (None, 0));
    assert!(w.mail().is_empty());

    // Nothing is due a minute later, nor an hour.
    tick(&w.state, at("2026-12-13 08:01:30")).await;
    tick(&w.state, at("2026-12-13 09:00:00")).await;
    assert_eq!(w.runs(report.id).await.len(), 1);
}

#[tokio::test]
async fn a_database_that_cannot_be_reached_is_retried_twice_ten_minutes_apart() {
    let w = world(Db::Unreachable, 1).await;
    let dashboard = two_cards(&w).await;
    let report = w.report(dashboard, DUE, |_| {}).await;
    let next = Some(at("2026-12-20 08:00:00"));

    tick(&w.state, at("2026-12-13 08:00:30")).await;
    let first = w.get(report.id).await;
    assert_eq!(first.retry_at, Some(at("2026-12-13 08:10:30")));
    assert_eq!((first.retry_attempt, first.next_run_at), (1, next));

    tick(&w.state, at("2026-12-13 08:10:29")).await;
    assert_eq!(w.runs(report.id).await.len(), 1);
    tick(&w.state, at("2026-12-13 08:10:30")).await;
    let second = w.get(report.id).await;
    assert_eq!(second.retry_at, Some(at("2026-12-13 08:20:30")));
    assert_eq!((second.retry_attempt, second.next_run_at), (2, next));

    tick(&w.state, at("2026-12-13 08:20:30")).await;
    let last = w.get(report.id).await;
    assert_eq!(
        (last.retry_at, last.retry_attempt, last.next_run_at),
        (None, 0, next)
    );

    // Each try is a run of its own, and all three say why they failed.
    let runs = w.runs(report.id).await;
    let triggers: Vec<_> = runs.iter().map(|r| r.trigger).collect();
    assert_eq!(
        triggers,
        [RunTrigger::Schedule, RunTrigger::Retry, RunTrigger::Retry]
    );
    assert!(runs.iter().all(|r| r.status == RunStatus::Failed));
    assert!(
        runs.iter()
            .all(|r| r.error_code.as_deref() == Some("report_all_cards_failed"))
    );
    assert!(runs.iter().all(|r| {
        r.failed_widgets
            .iter()
            .all(|f| f.code == "source_unavailable")
    }));
    assert!(w.mail().is_empty());
}

#[tokio::test]
async fn a_send_up_to_six_hours_late_goes_and_an_older_one_is_missed() {
    let w = world(Db::Unconfigured, 1).await;
    let dashboard = two_cards(&w).await;
    let on_time = w.report(dashboard, "2026-12-13 05:00:00", |_| {}).await;
    let too_late = w.report(dashboard, "2026-12-13 04:59:59", |_| {}).await;
    tick(&w.state, at("2026-12-13 11:00:00")).await;

    let sent = w.runs(on_time.id).await;
    assert_eq!((sent.len(), sent[0].status), (1, RunStatus::Failed));
    let missed = w.runs(too_late.id).await;
    assert_eq!(missed.len(), 1);
    assert_eq!(
        (missed[0].status, missed[0].trigger),
        (RunStatus::Missed, RunTrigger::Schedule)
    );
    assert_eq!(
        (missed[0].error_code.clone(), missed[0].finished_at),
        (None, Some(at("2026-12-13 11:00:00")))
    );
    // Both moved on to next Sunday.
    for id in [on_time.id, too_late.id] {
        assert_eq!(w.get(id).await.next_run_at, Some(at("2026-12-20 08:00:00")));
    }
}

#[tokio::test]
async fn a_tick_takes_ten_reports_at_most_oldest_first_and_never_a_paused_one() {
    let w = world(Db::Unconfigured, 1).await;
    let dashboard = two_cards(&w).await;
    let mut ids = Vec::new();
    for n in 0..11 {
        let due = format!("2026-12-13 08:{:02}:00", 11 - n);
        ids.push(w.report(dashboard, &due, |_| {}).await.id);
    }
    let paused = w.report(dashboard, DUE, |r| r.paused = true).await;

    tick(&w.state, at("2026-12-13 09:00:00")).await;
    let mut ran = Vec::new();
    for id in &ids {
        ran.push(w.runs(*id).await.len());
    }
    // The one due longest ago (last in the list) waits for the next minute.
    assert_eq!(ran.iter().sum::<usize>(), 10);
    assert_eq!(ran[0], 0);
    tick(&w.state, at("2026-12-13 09:01:00")).await;
    assert_eq!(w.runs(ids[0]).await.len(), 1);
    assert!(w.runs(paused.id).await.is_empty());
}

#[tokio::test]
async fn reports_go_before_alerts_in_a_tick() {
    let (capture, _guard) = crate::log_capture::Capture::start();
    let w = world(Db::Unconfigured, 1).await;
    let dashboard = two_cards(&w).await;
    w.report(dashboard, DUE, |_| {}).await;
    let widget = crate::alerts::tests::at("2026-12-13 08:00:00");
    let card = bi_store::repos::widgets::list(&w.state.pool, dashboard)
        .await
        .unwrap()[0]
        .id;
    let input = AlertInput {
        widget_id: card,
        name: "n".to_owned(),
        value: bi_store::json_fields::AlertValue::Card(Default::default()),
        op: Op::Gt,
        limit: Some("1".to_owned()),
        filters: Default::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: false,
        next_check_at: widget,
        recipients: w.viewer_ids(),
    };
    alerts::create(&w.state.pool, &input, w.admin.id)
        .await
        .unwrap();

    tick(&w.state, at("2026-12-13 08:30:00")).await;
    let log = capture.text();
    let report = log.find("report sent").expect("the report was sent");
    let alert = log.find("alert checked").expect("the alert was checked");
    assert!(report < alert, "{log}");
}

#[tokio::test]
async fn recipients_who_stopped_it_or_lost_the_right_get_nothing_and_no_card_is_read() {
    let w = world(Db::Unconfigured, 3).await;
    let dashboard = two_cards(&w).await;
    let report = w.report(dashboard, DUE, |_| {}).await;
    let [stopped, lost, _] = [w.viewers[0].id, w.viewers[1].id, w.viewers[2].id];
    stored::leave(&w.state.pool, report.id, stopped)
        .await
        .unwrap();
    permissions::revoke_project(&w.state.pool, lost, w.project.id)
        .await
        .unwrap();
    permissions::revoke_project(&w.state.pool, w.viewers[2].id, w.project.id)
        .await
        .unwrap();
    tick(&w.state, at("2026-12-13 08:00:30")).await;

    let run = &w.runs(report.id).await[0];
    // Two still follow the report, and neither may see it now.
    assert_eq!(
        (run.status, run.error_code.as_deref()),
        (RunStatus::Failed, Some("recipient_forbidden"))
    );
    assert_eq!((run.sent_count, run.recipient_count), (0, 2));
    assert!(run.failed_widgets.is_empty(), "no card was read");
    assert_eq!(w.get(report.id).await.retry_at, None);
}

#[tokio::test]
async fn when_everyone_stopped_it_the_run_is_sent_to_nobody_and_reads_nothing() {
    let w = world(Db::Unconfigured, 1).await;
    let dashboard = two_cards(&w).await;
    let report = w.report(dashboard, DUE, |_| {}).await;
    stored::leave(&w.state.pool, report.id, w.viewers[0].id)
        .await
        .unwrap();
    tick(&w.state, at("2026-12-13 08:00:30")).await;
    let run = &w.runs(report.id).await[0];
    assert_eq!(
        (run.status, run.error_code.clone()),
        (RunStatus::Sent, None)
    );
    assert_eq!((run.sent_count, run.recipient_count), (0, 0));
    assert!(run.failed_widgets.is_empty());
}

#[tokio::test]
async fn a_manual_send_leaves_the_next_time_and_a_pending_retry_alone() {
    let w = world(Db::Unreachable, 1).await;
    let dashboard = two_cards(&w).await;
    let report = w.report(dashboard, DUE, |_| {}).await;
    sqlx::query("UPDATE report_schedules SET retry_at = ?, retry_attempt = 1")
        .bind(at("2026-12-13 07:00:00"))
        .execute(&w.state.pool)
        .await
        .unwrap();
    let before = w.get(report.id).await;
    let now = at("2026-12-10 12:00:00");
    let run = begin(&w.state, &before, RunTrigger::Manual, now)
        .await
        .unwrap();
    let mail = w.state.config.mail.as_ref().unwrap();
    let turn = w.state.mail_turn.take().await.unwrap();
    execute(
        &w.state,
        mail,
        &turn,
        &before,
        (run, RunTrigger::Manual),
        now,
    )
    .await
    .unwrap();
    assert_eq!(w.get(report.id).await, before);
    let runs = w.runs(report.id).await;
    assert_eq!(
        (runs[0].trigger, runs[0].status),
        (RunTrigger::Manual, RunStatus::Failed)
    );
    // It is not retried either: the admin is looking at it.
    assert_eq!(w.get(report.id).await.retry_attempt, 1);
}
