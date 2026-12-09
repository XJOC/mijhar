use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::reports::{RunStatus, RunTrigger};

use super::{DUE, config, send_now};
use crate::test_support::reports::{Db, at, world, world_with};
use crate::test_support::smtp::Behaviour;

fn refusing(address: &str) -> Behaviour {
    Behaviour {
        refuse: [(address.to_owned(), u32::MAX)].into(),
        ..Behaviour::default()
    }
}

#[tokio::test]
async fn an_address_the_mail_server_refuses_is_counted_and_the_others_still_get_it() {
    let w = world_with(Db::Live, 3, refusing("v1@x.com")).await;
    let dashboard = w.dashboard(Vec::new()).await.id;
    w.card(
        dashboard,
        ChartType::Kpi,
        "Orders",
        "SELECT 1 AS total",
        config(None, &["total"]),
    )
    .await;
    let report = w.report(dashboard, DUE, |_| {}).await;
    let run = send_now(&w, &report, "2026-12-13 09:00:00").await;
    assert_eq!(
        (run.status, run.sent_count, run.recipient_count),
        (RunStatus::Sent, 2, 3)
    );
    assert_eq!(run.error_code.as_deref(), Some("smtp_recipient_rejected"));
    assert_eq!(run.rejected_user_ids, [w.viewers[1].id]);
    let mut to: Vec<String> = w.mail().iter().flat_map(|m| m.to.clone()).collect();
    to.sort();
    assert_eq!(to, ["v0@x.com", "v2@x.com"]);
}

#[tokio::test]
async fn everyone_refused_is_a_failed_run_that_is_not_tried_again() {
    let behaviour = Behaviour {
        refuse: [("v0@x.com".to_owned(), u32::MAX)].into(),
        ..Behaviour::default()
    };
    let w = world_with(Db::Live, 1, behaviour).await;
    let dashboard = w.dashboard(Vec::new()).await.id;
    w.card(
        dashboard,
        ChartType::Kpi,
        "Orders",
        "SELECT 1 AS total",
        config(None, &["total"]),
    )
    .await;
    let report = w.report(dashboard, DUE, |_| {}).await;
    crate::schedule::tick(&w.state, at("2026-12-13 08:00:30")).await;
    let run = &w.runs(report.id).await[0];
    assert_eq!((run.status, run.sent_count), (RunStatus::Failed, 0));
    assert_eq!(run.error_code.as_deref(), Some("smtp_recipient_rejected"));
    assert_eq!(w.get(report.id).await.retry_at, None);
}

#[tokio::test]
async fn a_busy_mail_server_is_retried_twice_ten_minutes_apart_and_the_report_arrives() {
    let w = world_with(
        Db::Live,
        1,
        Behaviour {
            busy: true,
            ..Behaviour::default()
        },
    )
    .await;
    let dashboard = w.dashboard(Vec::new()).await.id;
    w.card(
        dashboard,
        ChartType::Kpi,
        "Orders",
        "SELECT 1 AS total",
        config(None, &["total"]),
    )
    .await;
    let report = w.report(dashboard, DUE, |_| {}).await;
    crate::schedule::tick(&w.state, at("2026-12-13 08:00:30")).await;
    let first = w.get(report.id).await;
    assert_eq!(
        (first.retry_at, first.retry_attempt),
        (Some(at("2026-12-13 08:10:30")), 1)
    );
    assert_eq!(
        w.runs(report.id).await[0].error_code.as_deref(),
        Some("smtp_unavailable")
    );

    // The server recovers before the retry: it arrives, and the retries reset.
    let mut config = w.state.config.as_ref().clone();
    let working = crate::test_support::smtp::FakeSmtp::start(Behaviour::default())
        .await
        .unwrap();
    config.mail = Some(working.config());
    let mut w = w;
    w.state.config = std::sync::Arc::new(config);
    crate::schedule::tick(&w.state, at("2026-12-13 08:10:30")).await;
    let runs = w.runs(report.id).await;
    assert_eq!(
        (runs[1].trigger, runs[1].status),
        (RunTrigger::Retry, RunStatus::Sent)
    );
    let after = w.get(report.id).await;
    assert_eq!((after.retry_at, after.retry_attempt), (None, 0));
    assert_eq!(working.messages().len(), 1);
}

#[tokio::test]
async fn text_from_the_database_and_the_names_reach_the_mail_as_text() {
    let w = world(Db::Live, 1).await;
    let dashboard = w.dashboard(Vec::new()).await.id;
    let script = "<script>alert(1)</script>";
    w.card(
        dashboard,
        ChartType::Table,
        script,
        "SELECT '<script>alert(2)</script>' AS `<b>col</b>`",
        VisualConfig::default(),
    )
    .await;
    let report = w
        .report(dashboard, DUE, |r| r.name = script.to_owned())
        .await;
    send_now(&w, &report, "2026-12-13 09:00:00").await;
    let html = w.mail()[0].part("text/html");
    assert!(!html.contains("<script>"), "{html}");
    assert!(
        html.contains("&lt;script&gt;alert(2)&lt;/script&gt;"),
        "{html}"
    );
    assert!(html.contains("&lt;b&gt;col&lt;/b&gt;"), "{html}");
    // Nothing is fetched from elsewhere.
    for banned in ["<img", "src=", "url(", "<link"] {
        assert!(!html.contains(banned), "{banned}");
    }
}

#[tokio::test]
async fn the_mail_password_stays_out_of_the_log_of_a_whole_send() {
    let (capture, _guard) = crate::log_capture::Capture::start();
    let marker = "report-marker-secret-pw";
    let behaviour = Behaviour {
        login: Some(("reports".to_owned(), marker.to_owned())),
        ..Behaviour::default()
    };
    let w = world_with(Db::Live, 1, behaviour).await;
    let dashboard = w.dashboard(Vec::new()).await.id;
    w.card(
        dashboard,
        ChartType::Kpi,
        "Orders",
        "SELECT 1 AS total",
        config(None, &["total"]),
    )
    .await;
    let report = w.report(dashboard, DUE, |_| {}).await;
    crate::schedule::tick(&w.state, at("2026-12-13 08:00:30")).await;
    assert_eq!(w.mail().len(), 1);
    let log = capture.text();
    assert!(log.contains("report sent"), "{log}");
    assert!(!log.contains(marker), "{log}");
    let _ = report;
}
