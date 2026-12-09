//! Whole checks against the database `just test-db` starts: a real number
//! is read, the state moves, and real mail goes to a local SMTP listener.

use axum::http::{Method, StatusCode};
use bi_store::json_fields::{AlertValue, ColumnPick, DashboardFilter, FilterKind, NoColumn, Pick, PublicFilters};
use bi_store::models::{ChartType, ProjectPermission, Role, User, Widget};
use bi_store::repos::alerts::{self, Alert, AlertInput, EventKind, Frequency, Op, Repeat, State};
use bi_store::repos::{permissions, users};
use serde_json::json;

use super::tests::at;
use super::{Trigger, check};
use crate::state::AppState;
use crate::test_support::smtp::{Behaviour, FakeSmtp, Received};
use crate::test_support::{self, call, fixtures, signed_in};

struct World {
    smtp: FakeSmtp,
    _dir: tempfile::TempDir,
    state: AppState,
    admin: User,
    admin_cookie: String,
    viewer: User,
    project: i64,
    folder: i64,
}

async fn world() -> World {
    let smtp = FakeSmtp::start(Behaviour::default()).await.unwrap();
    let (dir, state) = test_support::state_with_mail(smtp.config()).await.unwrap();
    let (admin, admin_cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let (viewer, _) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600).await.unwrap();
    let project = fixtures::live_project(&state.pool, 5000).await;
    let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;
    let grant = ProjectPermission {
        user_id: viewer.id,
        project_id: project.id,
        all_folders: true,
        can_browse_tables: false,
    };
    permissions::grant_project(&state.pool, &grant).await.unwrap();
    World { smtp, _dir: dir, state, admin, admin_cookie, viewer, project: project.id, folder: folder.id }
}

fn number_filter(name: &str, kind: FilterKind) -> DashboardFilter {
    let mut filter = fixtures::text_filter(name);
    filter.kind = kind;
    filter.multiple = false;
    filter
}

impl World {
    async fn card(&self, kind: ChartType, sql: &str, filters: Vec<DashboardFilter>) -> Widget {
        let dashboard = fixtures::dashboard_with_filters(&self.state.pool, self.folder, filters).await;
        let widget = fixtures::sql_widget(&self.state.pool, dashboard.id, sql).await;
        let input = bi_store::repos::widgets::WidgetInput {
            builder: None,
            title: widget.title.clone(),
            chart_type: kind,
            sql_query: widget.sql_query.clone(),
            visual_config: widget.visual_config.clone(),
            position: 0,
            width: 2,
            height: 2,
            project_id: None,
            tab_id: None,
            body: None,
            rows_sql: None,
        };
        bi_store::repos::widgets::update(&self.state.pool, widget.id, &input).await.unwrap()
    }

    /// An hourly "above 50" alert on a card that is a number, due at 10:00.
    async fn alert(&self, widget: i64, change: impl FnOnce(&mut AlertInput)) -> Alert {
        let mut input = AlertInput {
            widget_id: widget,
            name: "Orders above 50".to_owned(),
            value: AlertValue::Card(NoColumn {}),
            op: Op::Gt,
            limit: Some("50".to_owned()),
            filters: PublicFilters::default(),
            frequency: Frequency::Hourly,
            hour: None,
            repeat: Repeat::Once,
            paused: false,
            next_check_at: at("2026-12-09 10:00:00"),
            recipients: vec![self.viewer.id],
        };
        change(&mut input);
        alerts::create(&self.state.pool, &input, self.admin.id).await.unwrap()
    }

    async fn check(&self, id: i64, trigger: Trigger, now: &str) {
        let turn = self.state.mail_turn.take().await.unwrap();
        let mail = self.state.config.mail.as_ref().unwrap();
        check_one(&self.state, mail, &turn, id, trigger, now).await;
    }

    async fn get(&self, id: i64) -> Alert {
        alerts::get(&self.state.pool, id).await.unwrap()
    }

    async fn kinds(&self, id: i64) -> Vec<EventKind> {
        let mut found = alerts::events(&self.state.pool, id, 50).await.unwrap();
        found.reverse();
        found.into_iter().map(|e| e.kind).collect()
    }

    fn mail(&self) -> Vec<Received> {
        self.smtp.messages()
    }

    async fn set_filter(&self, id: i64, name: &str, value: &str) {
        let json = format!(r#"{{"{name}":["{value}"]}}"#);
        sqlx::query("UPDATE alerts SET filters_json = ? WHERE id = ?")
            .bind(json)
            .bind(id)
            .execute(&self.state.pool)
            .await
            .unwrap();
    }
}

async fn check_one(
    state: &AppState,
    mail: &crate::mail::config::MailConfig,
    turn: &tokio::sync::OwnedSemaphorePermit,
    id: i64,
    trigger: Trigger,
    now: &str,
) {
    check(state, mail, turn, id, trigger, at(now)).await.unwrap();
}

const COUNT_UPTO: &str = "SELECT COUNT(*) AS c FROM numbers [[WHERE n <= {{upto}}]]";

async fn counting(world: &World) -> Widget {
    world.card(ChartType::Kpi, COUNT_UPTO, vec![number_filter("upto", FilterKind::Number)]).await
}

#[tokio::test]
async fn the_alert_fires_once_stays_quiet_recovers_and_fires_again() {
    let w = world().await;
    let card = counting(&w).await;
    let alert = w.alert(card.id, |a| a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into())).await;

    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00").await;
    let fired = w.get(alert.id).await;
    assert_eq!(fired.state, State::Met);
    assert_eq!(fired.last_value.as_deref(), Some("100"));
    assert_eq!(fired.last_sent_at, Some(at("2026-12-09 10:00:00")));
    assert_eq!(w.mail().len(), 1);
    assert_eq!(w.mail()[0].to, ["v@x.com"]);
    assert_eq!(w.smtp.connections(), 1);
    let events = alerts::events(&w.state.pool, alert.id, 5).await.unwrap();
    assert_eq!((events[0].kind, events[0].sent_count, events[0].recipient_count), (EventKind::Fired, 1, 1));

    // Still above the limit: nothing is sent and nothing is written.
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 11:00:00").await;
    assert_eq!(w.mail().len(), 1);
    assert_eq!(w.kinds(alert.id).await, [EventKind::Fired]);
    assert_eq!(w.get(alert.id).await.state_since, Some(at("2026-12-09 10:00:00")));

    // Back inside the limit: recovered, with no message about it.
    w.set_filter(alert.id, "upto", "10").await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 12:00:00").await;
    assert_eq!(w.get(alert.id).await.state, State::Ok);
    assert_eq!(w.kinds(alert.id).await, [EventKind::Fired, EventKind::Recovered]);
    assert_eq!(w.mail().len(), 1);

    // The limit itself is not above it.
    w.set_filter(alert.id, "upto", "50").await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 13:00:00").await;
    assert_eq!(w.get(alert.id).await.state, State::Ok);
    assert_eq!(w.mail().len(), 1);

    w.set_filter(alert.id, "upto", "51").await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 14:00:00").await;
    assert_eq!(w.get(alert.id).await.state, State::Met);
    assert_eq!(w.mail().len(), 2);
}

#[tokio::test]
async fn a_daily_reminder_goes_after_24_hours_and_a_manual_check_never_reminds() {
    let w = world().await;
    let card = counting(&w).await;
    let alert = w.alert(card.id, |a| {
        a.repeat = Repeat::Daily;
        a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into());
    }).await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00").await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-10 09:59:00").await;
    assert_eq!(w.mail().len(), 1);
    w.check(alert.id, Trigger::Manual, "2026-12-10 10:30:00").await;
    assert_eq!(w.mail().len(), 1);
    w.check(alert.id, Trigger::Scheduled, "2026-12-10 10:00:00").await;
    assert_eq!(w.mail().len(), 2);
    assert_eq!(w.kinds(alert.id).await, [EventKind::Fired, EventKind::Reminded]);
    assert_eq!(w.get(alert.id).await.last_sent_at, Some(at("2026-12-10 10:00:00")));
}

#[tokio::test]
async fn recipients_are_judged_at_send_time() {
    let w = world().await;
    let card = counting(&w).await;
    let (left, _) = signed_in(&w.state.pool, "left@x.com", Role::Viewer, 3600).await.unwrap();
    let (off, _) = signed_in(&w.state.pool, "off@x.com", Role::Viewer, 3600).await.unwrap();
    let (stripped, _) = signed_in(&w.state.pool, "gone@x.com", Role::Viewer, 3600).await.unwrap();
    for user in [&left, &off, &stripped] {
        let grant = ProjectPermission {
            user_id: user.id,
            project_id: w.project,
            all_folders: true,
            can_browse_tables: false,
        };
        permissions::grant_project(&w.state.pool, &grant).await.unwrap();
    }
    let everyone = vec![w.viewer.id, left.id, off.id, stripped.id];
    let alert = w.alert(card.id, |a| {
        a.recipients = everyone;
        a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into());
    }).await;
    // One stops it from the email, one is deactivated, one loses the folder.
    alerts::leave(&w.state.pool, alert.id, left.id).await.unwrap();
    users::update(&w.state.pool, off.id, Role::Viewer, false).await.unwrap();
    permissions::revoke_project(&w.state.pool, stripped.id, w.project).await.unwrap();

    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00").await;
    let sent: Vec<_> = w.mail().into_iter().flat_map(|m| m.to).collect();
    assert_eq!(sent, ["v@x.com"]);
    let event = &alerts::events(&w.state.pool, alert.id, 1).await.unwrap()[0];
    // Three still on the alert; one of them gets it.
    assert_eq!((event.sent_count, event.recipient_count), (1, 3));
}

#[tokio::test]
async fn a_refused_address_is_recorded_and_the_others_still_get_it() {
    let smtp = FakeSmtp::start(Behaviour {
        refuse: [("bad@x.com".to_owned(), u32::MAX)].into(),
        ..Behaviour::default()
    })
    .await
    .unwrap();
    let mut w = world().await;
    let (dir, state) = test_support::state_with_mail(smtp.config()).await.unwrap();
    let (admin, _) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let (good, _) = signed_in(&state.pool, "good@x.com", Role::Admin, 3600).await.unwrap();
    let (bad, _) = signed_in(&state.pool, "bad@x.com", Role::Admin, 3600).await.unwrap();
    let project = fixtures::live_project(&state.pool, 5000).await;
    w.smtp = smtp;
    w._dir = dir;
    w.state = state;
    w.admin = admin;
    w.folder = fixtures::folder(&w.state.pool, project.id, "A", 0).await.id;
    let card = counting(&w).await;
    let alert = w.alert(card.id, |a| {
        a.recipients = vec![bad.id, good.id];
        a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into());
    }).await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00").await;
    let events = alerts::events(&w.state.pool, alert.id, 1).await.unwrap();
    assert_eq!(events[0].rejected_user_ids, [bad.id]);
    assert_eq!(events[0].error_code.as_deref(), Some("smtp_recipient_rejected"));
    assert_eq!((events[0].sent_count, events[0].recipient_count), (1, 2));
    assert_eq!(w.mail().len(), 1);
    assert_eq!(w.get(alert.id).await.state, State::Met);
}

#[tokio::test]
async fn a_script_in_the_name_reaches_the_mail_as_text() {
    let w = world().await;
    let card = counting(&w).await;
    let alert = w.alert(card.id, |a| {
        a.name = "<script>alert(1)</script>".to_owned();
        a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into());
    }).await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00").await;
    let html = w.mail()[0].part("text/html");
    assert!(html.contains("100"), "{html}");
    assert!(!html.contains("<script>"), "{html}");
    assert!(html.contains("&lt;script&gt;alert(1)&lt;/script&gt;"), "{html}");
}

#[tokio::test]
async fn rows_appear_sends_the_head_of_the_table() {
    let w = world().await;
    let card = w.card(ChartType::Table, "SELECT n, n * 2 AS twice FROM numbers WHERE n <= {{upto}} ORDER BY n", vec![number_filter("upto", FilterKind::Number)]).await;
    let alert = w.alert(card.id, |a| {
        a.op = Op::Rows;
        a.limit = None;
        a.filters = PublicFilters([("upto".to_owned(), vec!["0".to_owned()])].into());
    }).await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00").await;
    assert_eq!(w.get(alert.id).await.state, State::Ok);
    assert!(w.mail().is_empty());

    w.set_filter(alert.id, "upto", "30").await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 11:00:00").await;
    let after = w.get(alert.id).await;
    assert_eq!((after.state, after.last_value.as_deref()), (State::Met, Some("5")));
    let message = &w.mail()[0];
    assert!(message.data.contains("multipart/alternative"));
    let html = message.part("text/html");
    assert!(html.contains("<th"), "{html}");
    assert!(html.contains(">5<"), "{html}");
    assert!(message.part("text/plain").contains("twice"));
}

#[tokio::test]
async fn a_null_a_missing_column_and_no_rows_fail_the_check_with_their_codes() {
    let w = world().await;
    let null = w.card(ChartType::Kpi, "SELECT NULL AS v", vec![]).await;
    let none = w.card(ChartType::Kpi, "SELECT n AS v FROM numbers WHERE n < 0", vec![]).await;
    let table = w.card(ChartType::Table, "SELECT n FROM numbers WHERE n <= 3", vec![]).await;
    let column = |name: &str| AlertValue::Column(ColumnPick { column: name.to_owned(), pick: Pick::Sum });

    let a = w.alert(null.id, |_| {}).await;
    let b = w.alert(none.id, |_| {}).await;
    let c = w.alert(table.id, |a| a.value = column("nope")).await;
    for id in [a.id, b.id, c.id] {
        w.check(id, Trigger::Scheduled, "2026-12-09 10:00:00").await;
    }
    for (id, code) in [(a.id, "alert_value_empty"), (b.id, "alert_value_empty"), (c.id, "alert_column_missing")] {
        let after = w.get(id).await;
        assert_eq!((after.state, after.last_error_code.as_deref()), (State::Failed, Some(code)));
        assert_eq!(after.retry_at, None);
        assert_eq!(w.kinds(id).await, [EventKind::Failed]);
    }
    assert!(w.mail().is_empty());

    // The same alert recovers by itself once the card gives a number.
    sqlx::query("UPDATE widgets SET sql_query = 'SELECT 70 AS v' WHERE id = ?")
        .bind(null.id)
        .execute(&w.state.pool)
        .await
        .unwrap();
    w.check(a.id, Trigger::Scheduled, "2026-12-09 11:00:00").await;
    assert_eq!(w.get(a.id).await.state, State::Met);
    assert_eq!(w.kinds(a.id).await, [EventKind::Failed, EventKind::Resumed, EventKind::Fired]);
    assert_eq!(w.mail().len(), 1);
}

#[tokio::test]
async fn decimals_are_summed_and_compared_without_rounding() {
    let w = world().await;
    let card = w.card(ChartType::Table, "SELECT c_dec AS v FROM types ORDER BY id", vec![]).await;
    let sum = AlertValue::Column(ColumnPick { column: "v".to_owned(), pick: Pick::Sum });
    let last = AlertValue::Column(ColumnPick { column: "v".to_owned(), pick: Pick::Last });
    let below = w.alert(card.id, |a| {
        a.value = sum;
        a.op = Op::Lt;
        a.limit = Some("-1234567890123456.7890".to_owned());
    }).await;
    let at_the_limit = w.alert(card.id, |a| {
        a.value = AlertValue::Column(ColumnPick { column: "v".to_owned(), pick: Pick::Sum });
        a.op = Op::Lt;
        a.limit = Some("-1234567890123456.7891".to_owned());
    }).await;
    let null_last = w.alert(card.id, |a| a.value = last).await;
    for id in [below.id, at_the_limit.id, null_last.id] {
        w.check(id, Trigger::Scheduled, "2026-12-09 10:00:00").await;
    }
    // A NULL row is skipped by a sum, and 4 decimals decide.
    assert_eq!(w.get(below.id).await.last_value.as_deref(), Some("-1234567890123456.7891"));
    assert_eq!(w.get(below.id).await.state, State::Met);
    assert_eq!(w.get(at_the_limit.id).await.state, State::Ok);
    // The last row's NULL is no number.
    assert_eq!(w.get(null_last.id).await.last_error_code.as_deref(), Some("alert_value_empty"));
}

#[tokio::test]
async fn relative_dates_are_resolved_by_the_clock_and_the_offset_of_the_check() {
    let w = world().await;
    let card = w.card(
        ChartType::Kpi,
        "SELECT DATEDIFF({{day}}, '2026-12-01') AS c",
        vec![number_filter("day", FilterKind::Date)],
    ).await;
    let alert = w.alert(card.id, |a| {
        a.op = Op::Lt;
        a.limit = Some("100".to_owned());
        a.filters = PublicFilters([("day".to_owned(), vec!["@day:3".to_owned()])].into());
    }).await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00").await;
    assert_eq!(w.get(alert.id).await.last_value.as_deref(), Some("5"));
    w.check(alert.id, Trigger::Scheduled, "2026-12-10 10:00:00").await;
    assert_eq!(w.get(alert.id).await.last_value.as_deref(), Some("6"));
    // The saved filters keep the relative value, not the date it gave.
    assert_eq!(w.get(alert.id).await.filters.0["day"], ["@day:3"]);
}

#[tokio::test]
async fn the_routes_check_preview_and_test_against_the_real_number() {
    let w = world().await;
    let card = counting(&w).await;
    let draft = json!({
        "widget_id": card.id, "name": "Orders", "value": {}, "op": "gt", "limit": "50",
        "filters": { "upto": ["100"] }, "frequency": "hourly", "hour": null, "repeat": "once",
        "recipients": [w.viewer.id],
    });
    let cookie = &w.admin_cookie;
    let preview = call(&w.state, Method::POST, "/api/v1/admin/alerts/preview", cookie, Some(draft.clone())).await.unwrap();
    assert_eq!(preview.status, StatusCode::OK, "{}", preview.body);
    assert_eq!(preview.body["value"], json!("100"));
    assert!(preview.body["html"].as_str().unwrap().contains("100"));
    assert!(preview.body["subject"].as_str().unwrap().contains("Orders"));
    assert!(w.mail().is_empty());

    let test = call(&w.state, Method::POST, "/api/v1/admin/alerts/test", cookie, Some(draft.clone())).await.unwrap();
    assert_eq!(test.status, StatusCode::NO_CONTENT);
    assert_eq!(w.mail().len(), 1);
    assert_eq!(w.mail()[0].to, ["a@x.com"]);

    let made = call(&w.state, Method::POST, "/api/v1/admin/alerts", cookie, Some(draft)).await.unwrap();
    let id = made.body["id"].as_i64().unwrap();
    let uri = format!("/api/v1/admin/alerts/{id}/check");
    let checked = call(&w.state, Method::POST, &uri, cookie, None).await.unwrap();
    assert_eq!(checked.status, StatusCode::OK);
    assert_eq!(checked.body["state"], json!("met"));
    assert_eq!(checked.body["last_value"], json!("100"));
    assert_eq!(w.mail().len(), 2);
    assert_eq!(w.mail()[1].to, ["v@x.com"]);
    let events = alerts::events(&w.state.pool, id, 5).await.unwrap();
    assert!(events[0].manual);
    // A second manual check changes nothing and sends nothing.
    call(&w.state, Method::POST, &uri, cookie, None).await.unwrap();
    assert_eq!(w.mail().len(), 2);
}

#[tokio::test]
async fn a_scheduled_tick_runs_the_whole_path_and_the_password_stays_out_of_the_log() {
    let (capture, _guard) = crate::log_capture::Capture::start();
    let marker = "tick-marker-secret-pw";
    let smtp = FakeSmtp::start(Behaviour {
        login: Some(("reports".to_owned(), marker.to_owned())),
        ..Behaviour::default()
    })
    .await
    .unwrap();
    let mut w = world().await;
    let (dir, state) = test_support::state_with_mail(smtp.config()).await.unwrap();
    let (admin, _) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let (viewer, _) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600).await.unwrap();
    let project = fixtures::live_project(&state.pool, 5000).await;
    let grant = ProjectPermission { user_id: viewer.id, project_id: project.id, all_folders: true, can_browse_tables: false };
    permissions::grant_project(&state.pool, &grant).await.unwrap();
    w.folder = fixtures::folder(&state.pool, project.id, "A", 0).await.id;
    w.smtp = smtp;
    w._dir = dir;
    w.state = state;
    w.admin = admin;
    w.viewer = viewer;
    let card = counting(&w).await;
    let alert = w.alert(card.id, |a| a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into())).await;

    crate::schedule::tick(&w.state, at("2026-12-09 10:30:00")).await;
    assert_eq!(w.get(alert.id).await.state, State::Met);
    assert_eq!(w.mail().len(), 1);

    // Now the same login is refused: the check fails, and says so.
    let wrong = w.alert(card.id, |a| a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into())).await;
    let mut config = w.state.config.as_ref().clone();
    if let Some(mail) = config.mail.as_mut() {
        mail.login = Some(crate::mail::config::Login {
            user: "reports".to_owned(),
            password: crate::mail::config::SmtpPassword::new(format!("{marker}-changed")),
        });
    }
    w.state.config = std::sync::Arc::new(config);
    crate::schedule::tick(&w.state, at("2026-12-09 10:31:00")).await;
    let failed = w.get(wrong.id).await;
    assert_eq!((failed.state, failed.last_error_code.as_deref()), (State::Failed, Some("smtp_auth_failed")));
    assert_eq!(failed.retry_at, None);

    let log = capture.text();
    assert!(log.contains("alert checked"), "{log}");
    assert!(!log.contains(marker), "{log}");
    let seen = format!("{:?}", w.state.config);
    assert!(!seen.contains(marker), "{seen}");
}
