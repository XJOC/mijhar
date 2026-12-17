//! Whole sends against the database `just test-db` starts: real cards are
//! read, one message is written for everyone, and real mail goes to a local
//! SMTP listener.

use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::reports as stored;
use bi_store::repos::reports::{Report, Run, RunStatus, RunTrigger};

use crate::reports::{begin, execute};
use crate::test_support::fixtures;
use crate::test_support::reports::{Db, World, at, world};
use crate::test_support::smtp::Received;

mod delivery;
mod filters;
mod protected;

pub(super) const DUE: &str = "2026-12-13 08:00:00";

pub(super) fn config(x: Option<&str>, y: &[&str]) -> VisualConfig {
    VisualConfig {
        x: x.map(str::to_owned),
        y: y.iter().map(|name| (*name).to_owned()).collect(),
        ..VisualConfig::default()
    }
}

/// Six cards of six kinds: a number, bars, a line, a table, progress, and a
/// query that fails. Returns the dashboard and the failing card.
pub(super) async fn six_cards(w: &World) -> (i64, i64) {
    let dashboard = w.dashboard(Vec::new()).await.id;
    let mut money = config(None, &["total"]);
    money.money = vec!["total".to_owned()];
    let mut progress = config(None, &["done"]);
    progress.goal = Some(bi_store::json_fields::Goal::Column {
        column: "target".to_owned(),
    });
    let cards = [
        (
            ChartType::Kpi,
            "Orders",
            "SELECT COUNT(*) AS total FROM numbers",
            money,
        ),
        (
            ChartType::Bar,
            "By group",
            "SELECT CONCAT('g', n) AS grp, n * 10 AS v FROM numbers WHERE n <= 8",
            config(Some("grp"), &["v"]),
        ),
        (
            ChartType::Line,
            "By day",
            "SELECT n AS day, n * 2 AS v FROM numbers WHERE n <= 20 ORDER BY n",
            config(Some("day"), &["v"]),
        ),
        (
            ChartType::Table,
            "Latest",
            "SELECT n, n * 2 AS dbl, CONCAT('row ', n) AS label, n * 3 AS tri, n * 4 AS quad \
             FROM numbers WHERE n <= 60 ORDER BY n",
            VisualConfig::default(),
        ),
        (
            ChartType::Progress,
            "Target",
            "SELECT 40 AS done, 80 AS target",
            progress,
        ),
    ];
    for (kind, title, sql, visual) in cards {
        w.card(dashboard, kind, title, sql, visual).await;
    }
    let broken = w
        .card(
            dashboard,
            ChartType::Table,
            "Broken",
            "SELECT * FROM no_such_table",
            VisualConfig::default(),
        )
        .await;
    (dashboard, broken.id)
}

/// Sends the report now, by hand, and returns the run it wrote.
pub(super) async fn send_now(w: &World, report: &Report, now: &str) -> Run {
    let trigger = RunTrigger::Manual;
    let run = begin(&w.state, report, trigger, at(now)).await.unwrap();
    let mail = w.state.config.mail.as_ref().unwrap();
    let turn = w.state.mail_turn.take().await.unwrap();
    execute(&w.state, mail, &turn, report, (run, trigger), at(now))
        .await
        .unwrap();
    stored::run(&w.state.pool, report.id, run).await.unwrap()
}

#[tokio::test]
async fn six_cards_one_failing_reach_two_recipients_and_not_the_third() {
    let w = world(Db::Live, 3).await;
    let (dashboard, broken) = six_cards(&w).await;
    let report = w.report(dashboard, DUE, |_| {}).await;
    // The third lost the right to see the folder after the report was made.
    fixtures::revoke_folder(&w.state.pool, w.viewers[2].id, w.folder).await;

    crate::schedule::tick(&w.state, at("2026-12-13 08:00:30")).await;
    let runs = w.runs(report.id).await;
    assert_eq!(runs.len(), 1);
    let run = &runs[0];
    assert_eq!(
        (run.status, run.trigger),
        (RunStatus::Partial, RunTrigger::Schedule)
    );
    assert_eq!((run.sent_count, run.recipient_count), (2, 3));
    assert_eq!(run.error_code, None);
    assert_eq!(run.failed_widgets.len(), 1);
    assert_eq!(
        (
            run.failed_widgets[0].widget_id,
            run.failed_widgets[0].code.as_str()
        ),
        (broken, "query_failed")
    );
    assert_eq!(
        w.get(report.id).await.next_run_at,
        Some(at("2026-12-20 08:00:00"))
    );

    let mail = w.mail();
    check_recipients(&mail);
    check_message(&mail[0]);

    // One query a card, with no user, and the broken one logged as an error.
    let logs = fixtures::query_logs(&w.state.pool).await;
    assert_eq!(logs.len(), 6, "{logs:?}");
    assert!(
        logs.iter()
            .all(|l| l.source == "schedule" && l.user_id.is_none())
    );
    let errors: Vec<_> = logs.iter().filter(|l| l.status == "error").collect();
    assert_eq!(errors.len(), 1);
    assert_eq!(errors[0].widget_id, Some(broken));
}

#[tokio::test]
async fn a_second_send_reads_the_cards_from_the_cache_and_asks_the_database_only_for_the_rest() {
    let w = world(Db::Live, 1).await;
    let (dashboard, _) = six_cards(&w).await;
    let report = w.report(dashboard, DUE, |_| {}).await;
    send_now(&w, &report, "2026-12-13 09:00:00").await;
    assert_eq!(fixtures::query_logs(&w.state.pool).await.len(), 6);
    let run = send_now(&w, &report, "2026-12-13 09:00:10").await;
    // Five results were whole and kept; only the broken query ran again.
    assert_eq!(fixtures::query_logs(&w.state.pool).await.len(), 7);
    assert_eq!(run.status, RunStatus::Partial);
    // Even when permissions return to their prior state, all six cards must run again.
    fixtures::revoke_folder(&w.state.pool, w.viewers[0].id, w.folder).await;
    fixtures::grant_folder(&w.state.pool, w.viewers[0].id, w.folder).await;
    let fresh = send_now(&w, &report, "2026-12-13 09:00:20").await;
    assert_eq!(fresh.status, RunStatus::Partial);
    assert_eq!(fixtures::query_logs(&w.state.pool).await.len(), 13);
    // A manual send neither moved the next time nor left a retry.
    let after = w.get(report.id).await;
    assert_eq!(
        (after.next_run_at, after.retry_at),
        (report.next_run_at, None)
    );
}

#[tokio::test]
async fn a_card_left_out_is_not_read_and_one_added_later_is_sent() {
    let w = world(Db::Live, 1).await;
    let (dashboard, broken) = six_cards(&w).await;
    let report = w
        .report(dashboard, DUE, |r| r.hidden_widgets = vec![broken])
        .await;
    let first = send_now(&w, &report, "2026-12-13 09:00:00").await;
    assert_eq!(
        (first.status, first.failed_widgets.len()),
        (RunStatus::Sent, 0)
    );
    assert_eq!(fixtures::query_logs(&w.state.pool).await.len(), 5);

    w.card(
        dashboard,
        ChartType::Kpi,
        "Added later",
        "SELECT 7 AS total",
        config(None, &["total"]),
    )
    .await;
    send_now(&w, &report, "2026-12-13 09:01:00").await;
    let html = w.mail().last().unwrap().part("text/html");
    assert!(
        html.contains("Added later") && !html.contains("Broken"),
        "{html}"
    );
}

#[tokio::test]
async fn every_card_failing_is_a_failed_run_with_nothing_sent() {
    let w = world(Db::Live, 1).await;
    let dashboard = w.dashboard(Vec::new()).await.id;
    for title in ["a", "b"] {
        w.card(
            dashboard,
            ChartType::Table,
            title,
            "SELECT * FROM no_such_table",
            VisualConfig::default(),
        )
        .await;
    }
    let report = w.report(dashboard, DUE, |_| {}).await;
    let run = send_now(&w, &report, "2026-12-13 09:00:00").await;
    assert_eq!(run.status, RunStatus::Failed);
    assert_eq!(run.error_code.as_deref(), Some("report_all_cards_failed"));
    assert_eq!(run.failed_widgets.len(), 2);
    assert!(w.mail().is_empty());
}

fn check_recipients(mail: &[Received]) {
    // One message each, to that person alone, and not to the third.
    let mut to: Vec<String> = mail.iter().flat_map(|m| m.to.clone()).collect();
    to.sort();
    assert_eq!(to, ["v0@x.com", "v1@x.com"]);
    assert!(mail.iter().all(|m| m.to.len() == 1));
    assert!(
        mail[0]
            .data
            .contains("List-Unsubscribe: <https://bi.example.com/schedules/")
    );
}

fn check_message(message: &Received) {
    let html = message.part("text/html");
    for want in [
        "1,000 ر.س", // the number card, in riyals
        "g8",        // the top of the bars
        "أخرى",      // the bars after the fifth
        "row 1",     // the table's first row
        "أول 5 صفوف من 60، وفي اللوحة أعمدة أخرى",
        "الهدف: 80",        // progress
        "تعذّرت وقت الإرسال", // the failing card says so
        "فلم تُضمَّن أرقامها.",
    ] {
        assert!(html.contains(want), "{want}\n{html}");
    }
    let text = message.part("text/plain");
    assert!(
        text.contains("g8: 80") && text.contains("تعذّرت وقت الإرسال"),
        "{text}"
    );
}
