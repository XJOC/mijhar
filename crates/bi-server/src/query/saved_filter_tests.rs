//! A report or an alert that holds a value for a filter its dashboard no
//! longer has. The project's database cannot be reached here, so a card that
//! was read would fail as `source_unavailable` and ask for a retry: neither
//! happens.

use axum::http::{Method, StatusCode};
use bi_store::json_fields::{AlertValue, NoColumn, PublicFilters, VisualConfig};
use bi_store::models::ChartType;
use bi_store::repos::alerts::{self, Alert, AlertInput, EventKind, Frequency, Op, Repeat, State};
use bi_store::repos::reports::{RunStatus, RunTrigger};
use serde_json::{Value, json};

use crate::reports::{begin, execute};
use crate::schedule::tick;
use crate::test_support::reports::{Db, World, at, world};
use crate::test_support::{Sent, call, fixtures};

const DUE: &str = "2026-12-13 08:00:00";
const CODE: &str = "saved_filter_missing";

/// A dashboard whose one filter is `city`, with a number card on it.
async fn seed() -> (World, i64, i64) {
    let w = world(Db::Unreachable, 1).await;
    let dashboard = w.dashboard(vec![fixtures::text_filter("city")]).await.id;
    let card = w
        .card(
            dashboard,
            ChartType::Kpi,
            "Revenue",
            "SELECT 1",
            VisualConfig::default(),
        )
        .await
        .id;
    (w, dashboard, card)
}

fn held(name: &str, value: &str) -> PublicFilters {
    PublicFilters([(name.to_owned(), vec![value.to_owned()])].into())
}

async fn alert(w: &World, card: i64, filters: PublicFilters) -> Alert {
    let input = AlertInput {
        widget_id: card,
        name: "n".to_owned(),
        value: AlertValue::Card(NoColumn {}),
        op: Op::Gt,
        limit: Some("50".to_owned()),
        filters,
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: false,
        next_check_at: at(DUE),
        recipients: w.viewer_ids(),
    };
    alerts::create(&w.state.pool, &input, w.admin.id)
        .await
        .unwrap()
}

async fn post(w: &World, uri: &str, body: Option<Value>) -> Sent {
    call(&w.state, Method::POST, uri, &w.admin_cookie, body)
        .await
        .unwrap()
}

async fn put(w: &World, uri: &str, body: Value) -> Sent {
    call(&w.state, Method::PUT, uri, &w.admin_cookie, Some(body))
        .await
        .unwrap()
}

/// What the routes take, with a value for a filter the board does not have.
fn report_body(w: &World, dashboard: i64) -> Value {
    json!({
        "dashboard_id": dashboard, "name": "Weekly", "cadence": "weekly", "weekdays": [0],
        "month_day": null, "hour": 8, "filters": { "country": ["SA"] },
        "hidden_widgets": [], "recipients": w.viewer_ids(),
    })
}

fn alert_body(w: &World, card: i64) -> Value {
    json!({
        "widget_id": card, "name": "Over 50", "value": {}, "op": "gt", "limit": "50",
        "filters": { "country": ["SA"] }, "frequency": "hourly", "hour": null,
        "repeat": "once", "recipients": w.viewer_ids(),
    })
}

async fn nothing_was_read_or_sent(w: &World) {
    assert!(w.mail().is_empty());
    assert!(fixtures::query_logs(&w.state.pool).await.is_empty());
}

#[tokio::test]
async fn a_scheduled_and_a_manual_send_fail_once_without_reading_a_card() {
    let (w, dashboard, _) = seed().await;
    let report = w
        .report(dashboard, DUE, |r| r.filters = held("country", "SA"))
        .await;
    tick(&w.state, at("2026-12-13 08:00:30")).await;
    let after = w.get(report.id).await;
    assert_eq!((after.retry_at, after.retry_attempt), (None, 0));

    let now = at("2026-12-13 09:00:00");
    let manual = begin(&w.state, &after, RunTrigger::Manual, now)
        .await
        .unwrap();
    let mail = w.state.config.mail.as_ref().unwrap();
    let turn = w.state.mail_turn.take().await.unwrap();
    let job = (manual, RunTrigger::Manual);
    execute(&w.state, mail, &turn, &after, job, now)
        .await
        .unwrap();

    let runs = w.runs(report.id).await;
    assert_eq!(runs.len(), 2);
    for run in runs {
        assert_eq!(
            (run.status, run.error_code.as_deref()),
            (RunStatus::Failed, Some(CODE))
        );
        assert!(run.failed_widgets.is_empty());
    }
    nothing_was_read_or_sent(&w).await;
}

#[tokio::test]
async fn a_due_and_a_manual_check_fail_once_without_reading_the_card() {
    let (w, _, card) = seed().await;
    let made = alert(&w, card, held("country", "SA")).await;
    tick(&w.state, at("2026-12-13 08:00:30")).await;
    let after = alerts::get(&w.state.pool, made.id).await.unwrap();
    assert_eq!(
        (after.state, after.last_error_code.as_deref()),
        (State::Failed, Some(CODE))
    );
    assert_eq!((after.retry_at, after.retry_attempt), (None, 0));

    let uri = format!("/api/v1/admin/alerts/{}/check", made.id);
    let checked = post(&w, &uri, None).await;
    assert_eq!(checked.status, StatusCode::OK, "{}", checked.body);
    assert_eq!(checked.body["last_error_code"], json!(CODE));
    let events = alerts::events(&w.state.pool, made.id, 10).await.unwrap();
    assert_eq!(events.len(), 1);
    assert_eq!(
        (events[0].kind, events[0].error_code.as_deref()),
        (EventKind::Failed, Some(CODE))
    );
    nothing_was_read_or_sent(&w).await;
}

#[tokio::test]
async fn the_preview_and_the_test_of_both_say_why() {
    let (w, dashboard, card) = seed().await;
    let report = report_body(&w, dashboard);
    let alert = alert_body(&w, card);
    for (kind, body) in [("schedules", report), ("alerts", alert)] {
        for route in ["preview", "test"] {
            let uri = format!("/api/v1/admin/{kind}/{route}");
            let sent = post(&w, &uri, Some(body.clone())).await;
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{uri}");
            assert_eq!(sent.body, json!({ "code": CODE }), "{uri}");
        }
    }
    nothing_was_read_or_sent(&w).await;
}

#[tokio::test]
async fn a_broken_report_or_alert_can_be_paused_with_its_filters_but_not_resumed() {
    let (w, dashboard, card) = seed().await;
    let report = w
        .report(dashboard, DUE, |r| r.filters = held("country", "SA"))
        .await;
    let made = alert(&w, card, held("country", "SA")).await;
    let cases = [
        ("schedules", report.id, report_body(&w, dashboard)),
        ("alerts", made.id, alert_body(&w, card)),
    ];
    for (kind, id, mut body) in cases {
        let uri = format!("/api/v1/admin/{kind}/{id}");

        body["paused"] = json!(true);
        let paused = put(&w, &uri, body.clone()).await;
        assert_eq!(paused.status, StatusCode::OK, "{uri} {}", paused.body);
        assert_eq!(paused.body["paused"], json!(true));
        assert_eq!(paused.body["filters"], body["filters"]);

        // Running it is still refused, paused or not.
        for route in ["preview", "test"] {
            let draft = format!("/api/v1/admin/{kind}/{route}");
            let sent = post(&w, &draft, Some(body.clone())).await;
            assert_eq!(sent.body, json!({ "code": CODE }), "{draft}");
        }

        // Pausing excuses the gone name and nothing else.
        let mut wrong = body.clone();
        wrong["filters"]["city"] = json!(["@day:1"]);
        let refused = put(&w, &uri, wrong).await;
        assert_eq!(refused.body, json!({ "code": "invalid_input" }), "{uri}");

        body["paused"] = json!(false);
        let resumed = put(&w, &uri, body).await;
        assert_eq!(resumed.status, StatusCode::UNPROCESSABLE_ENTITY, "{uri}");
        assert_eq!(resumed.body, json!({ "code": CODE }), "{uri}");
    }
    nothing_was_read_or_sent(&w).await;
}

/// The alert editor saves every filter of the dashboard, empty ones too.
#[tokio::test]
async fn a_gone_filter_that_holds_nothing_does_not_stop_either() {
    let (w, dashboard, card) = seed().await;
    let report = w
        .report(dashboard, DUE, |r| r.filters = held("country", ""))
        .await;
    let nothing = PublicFilters([("country".to_owned(), Vec::new())].into());
    let made = alert(&w, card, nothing).await;
    tick(&w.state, at("2026-12-13 08:00:30")).await;

    // Both got as far as the database.
    let run = &w.runs(report.id).await[0];
    assert_eq!(run.failed_widgets[0].code, "source_unavailable");
    let after = alerts::get(&w.state.pool, made.id).await.unwrap();
    assert_eq!(after.last_error_code.as_deref(), Some("source_unavailable"));
}
