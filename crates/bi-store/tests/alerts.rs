mod common;

use bi_store::StoreError;
use bi_store::json_fields::{AlertValue, ColumnPick, NoColumn, Pick, PublicFilters};
use bi_store::models::Role;
use bi_store::repos::alerts::{
    self, Alert, AlertInput, CheckRecord, EventKind, Frequency, MAX_ALERTS, MAX_RECIPIENTS,
    NewEvent, Op, Repeat, State,
};
use bi_store::repos::{cleanup, users};
use sqlx::types::chrono::{DateTime, NaiveDateTime};
use sqlx::{AssertSqlSafe, SqlitePool};

fn at(text: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S").unwrap_or_default()
}

/// An admin, a card on a dashboard, and viewers to receive mail. Returns
/// (admin id, widget id, viewer ids).
async fn seed(pool: &SqlitePool, viewers: usize) -> common::TestResult<(i64, i64, Vec<i64>)> {
    let admin = users::create(pool, "admin@x.com", "Maker", Role::Admin).await?;
    let project = common::project(pool, "alpha").await?;
    let folder = common::folder(pool, project.id, "Sales").await?;
    let dashboard = common::dashboard(pool, folder.id).await?;
    let widget: i64 = sqlx::query_scalar(
        "INSERT INTO widgets (dashboard_id, title, chart_type, sql_query, visual_config_json) \
         VALUES (?, 'w', 'kpi', 'SELECT 1', '{\"x\":null,\"y\":[]}') RETURNING id",
    )
    .bind(dashboard)
    .fetch_one(pool)
    .await?;
    let mut ids = Vec::new();
    for n in 0..viewers {
        ids.push(common::viewer(pool, &format!("v{n}@x.com")).await?.id);
    }
    Ok((admin.id, widget, ids))
}

fn input(widget_id: i64, recipients: Vec<i64>) -> AlertInput {
    AlertInput {
        widget_id,
        name: "Cancelled today".to_owned(),
        value: AlertValue::Card(NoColumn {}),
        op: Op::Gt,
        limit: Some("50".to_owned()),
        filters: PublicFilters::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: false,
        next_check_at: at("2026-12-09 10:00:00"),
        recipients,
    }
}

async fn make(
    pool: &SqlitePool,
    widget: i64,
    admin: i64,
    to: Vec<i64>,
) -> Result<Alert, StoreError> {
    alerts::create(pool, &input(widget, to), admin).await
}

#[tokio::test]
async fn an_alert_is_stored_with_its_recipients_and_starts_new() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, viewers) = seed(&pool, 2).await.unwrap();
    let made = make(&pool, widget, admin, viewers.clone()).await.unwrap();
    assert_eq!(made.state, State::New);
    assert_eq!(made.limit.as_deref(), Some("50"));
    assert_eq!(made.next_check_at, Some(at("2026-12-09 10:00:00")));
    assert_eq!(made.paused_at, None);
    assert_eq!((made.retry_at, made.retry_attempt), (None, 0));
    assert_eq!(made.created_by, admin);

    let who = alerts::recipients(&pool, made.id).await.unwrap();
    assert_eq!(who.iter().map(|r| r.user_id).collect::<Vec<_>>(), viewers);
    assert!(who.iter().all(|r| r.left_at.is_none() && r.is_active));
    assert_eq!(alerts::get(&pool, made.id).await.unwrap(), made);
}

#[tokio::test]
async fn the_json_columns_round_trip_through_their_structs() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, _) = seed(&pool, 0).await.unwrap();
    let mut wanted = input(widget, vec![admin]);
    wanted.value = AlertValue::Column(ColumnPick {
        column: "revenue".to_owned(),
        pick: Pick::Sum,
    });
    wanted.filters = PublicFilters([("day".to_owned(), vec!["@day:0".to_owned()])].into());
    let made = alerts::create(&pool, &wanted, admin).await.unwrap();
    assert_eq!(made.value, wanted.value);
    assert_eq!(made.filters, wanted.filters);
    let raw: String = sqlx::query_scalar("SELECT value_json FROM alerts")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(raw, r#"{"column":"revenue","pick":"sum"}"#);

    sqlx::query("UPDATE alerts SET filters_json = '{\"day\":\"x\"}'")
        .execute(&pool)
        .await
        .unwrap();
    assert!(alerts::get(&pool, made.id).await.is_err());
}

#[tokio::test]
async fn the_schema_ties_the_limit_to_the_op_and_the_hour_to_the_frequency() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, _) = seed(&pool, 0).await.unwrap();
    let mut rows_with_limit = input(widget, vec![admin]);
    rows_with_limit.op = Op::Rows;
    assert!(
        alerts::create(&pool, &rows_with_limit, admin)
            .await
            .is_err()
    );
    let mut daily_without_hour = input(widget, vec![admin]);
    daily_without_hour.frequency = Frequency::Daily;
    assert!(
        alerts::create(&pool, &daily_without_hour, admin)
            .await
            .is_err()
    );
    let mut rows = input(widget, vec![admin]);
    rows.op = Op::Rows;
    rows.limit = None;
    assert_eq!(
        alerts::create(&pool, &rows, admin).await.unwrap().limit,
        None
    );
}

#[tokio::test]
async fn an_alert_needs_a_card_and_known_users() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, _) = seed(&pool, 0).await.unwrap();
    assert!(matches!(
        make(&pool, 999, admin, vec![admin]).await,
        Err(StoreError::NotFound)
    ));
    assert!(matches!(
        make(&pool, widget, admin, vec![999]).await,
        Err(StoreError::NotFound)
    ));
    // The failed attempts left nothing behind.
    assert!(alerts::list(&pool, None).await.unwrap().is_empty());
}

#[tokio::test]
async fn the_instance_holds_200_alerts_and_an_alert_50_recipients() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, viewers) = seed(&pool, MAX_RECIPIENTS + 1).await.unwrap();
    let too_many = make(&pool, widget, admin, viewers.clone()).await;
    assert!(matches!(too_many, Err(StoreError::Conflict)));
    let exactly = make(&pool, widget, admin, viewers[..MAX_RECIPIENTS].to_vec()).await;
    assert!(exactly.is_ok());
    let id = exactly.unwrap().id;
    let update = alerts::update(&pool, id, &input(widget, viewers)).await;
    assert!(matches!(update, Err(StoreError::Conflict)));

    for _ in 1..MAX_ALERTS {
        make(&pool, widget, admin, vec![admin]).await.unwrap();
    }
    let last = make(&pool, widget, admin, vec![admin]).await;
    assert!(matches!(last, Err(StoreError::Conflict)));
    assert_eq!(
        i64::try_from(alerts::list(&pool, None).await.unwrap().len()).unwrap(),
        MAX_ALERTS
    );
}

#[tokio::test]
async fn an_update_keeps_who_left_and_does_not_bring_them_back() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, viewers) = seed(&pool, 3).await.unwrap();
    let made = make(&pool, widget, admin, viewers[..2].to_vec())
        .await
        .unwrap();
    alerts::leave(&pool, made.id, viewers[0]).await.unwrap();

    let mut wanted = input(widget, vec![viewers[0], viewers[2]]);
    wanted.name = "Renamed".to_owned();
    let updated = alerts::update(&pool, made.id, &wanted).await.unwrap();
    assert_eq!(updated.name, "Renamed");
    let who = alerts::recipients(&pool, made.id).await.unwrap();
    let mut state: Vec<_> = who
        .iter()
        .map(|r| (r.user_id, r.left_at.is_some()))
        .collect();
    state.sort_unstable();
    assert_eq!(state, [(viewers[0], true), (viewers[2], false)]);
}

#[tokio::test]
async fn pausing_clears_the_next_check_and_resuming_sets_it() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, _) = seed(&pool, 0).await.unwrap();
    let made = make(&pool, widget, admin, vec![admin]).await.unwrap();
    let mut wanted = input(widget, vec![admin]);
    wanted.paused = true;
    let paused = alerts::update(&pool, made.id, &wanted).await.unwrap();
    assert!(paused.paused_at.is_some());
    assert_eq!(paused.next_check_at, None);
    let due = alerts::due(&pool, at("2030-01-01 00:00:00"), 10)
        .await
        .unwrap();
    assert!(due.is_empty());

    wanted.paused = false;
    let resumed = alerts::update(&pool, made.id, &wanted).await.unwrap();
    assert_eq!(resumed.paused_at, None);
    assert_eq!(resumed.next_check_at, Some(at("2026-12-09 10:00:00")));
}

#[tokio::test]
async fn leaving_is_idempotent_and_only_for_recipients() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, viewers) = seed(&pool, 2).await.unwrap();
    let made = make(&pool, widget, admin, vec![viewers[0]]).await.unwrap();
    assert_eq!(
        alerts::name_for_recipient(&pool, made.id, viewers[0])
            .await
            .unwrap(),
        "Cancelled today"
    );
    alerts::leave(&pool, made.id, viewers[0]).await.unwrap();
    let first = alerts::recipients(&pool, made.id).await.unwrap()[0].left_at;
    alerts::leave(&pool, made.id, viewers[0]).await.unwrap();
    assert_eq!(
        alerts::recipients(&pool, made.id).await.unwrap()[0].left_at,
        first
    );
    assert!(first.is_some());

    assert!(matches!(
        alerts::leave(&pool, made.id, viewers[1]).await,
        Err(StoreError::NotFound)
    ));
    assert!(matches!(
        alerts::name_for_recipient(&pool, made.id, viewers[1]).await,
        Err(StoreError::NotFound)
    ));
    assert!(matches!(
        alerts::name_for_recipient(&pool, 999, viewers[0]).await,
        Err(StoreError::NotFound)
    ));
}

#[tokio::test]
async fn due_alerts_come_oldest_first_and_skip_the_paused() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, _) = seed(&pool, 0).await.unwrap();
    let mut ids = Vec::new();
    for time in [
        "2026-12-09 09:00:00",
        "2026-12-09 08:00:00",
        "2026-12-09 12:00:00",
    ] {
        let mut wanted = input(widget, vec![admin]);
        wanted.next_check_at = at(time);
        ids.push(alerts::create(&pool, &wanted, admin).await.unwrap().id);
    }
    let mut paused = input(widget, vec![admin]);
    paused.paused = true;
    alerts::create(&pool, &paused, admin).await.unwrap();

    let now = at("2026-12-09 10:00:00");
    let due = alerts::due(&pool, now, 10).await.unwrap();
    assert_eq!(
        due.iter().map(|d| d.id).collect::<Vec<_>>(),
        [ids[1], ids[0]]
    );
    assert!(due.iter().all(|d| !d.retry));
    let limited = alerts::due(&pool, now, 1).await.unwrap();
    assert_eq!(limited.len(), 1);
    assert_eq!(limited[0].id, ids[1]);
}

#[tokio::test]
async fn a_claim_writes_the_next_check_first_and_only_once() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, _) = seed(&pool, 0).await.unwrap();
    let made = make(&pool, widget, admin, vec![admin]).await.unwrap();
    let now = at("2026-12-09 10:00:00");
    let next = at("2026-12-09 11:00:00");
    assert!(alerts::claim(&pool, made.id, now, next).await.unwrap());
    assert_eq!(
        alerts::get(&pool, made.id).await.unwrap().next_check_at,
        Some(next)
    );
    // Taken: a second claim at the same time finds nothing due.
    assert!(!alerts::claim(&pool, made.id, now, next).await.unwrap());
    assert!(alerts::due(&pool, now, 10).await.unwrap().is_empty());
    assert!(!alerts::claim(&pool, 999, now, next).await.unwrap());
}

fn record(state: State, changed: bool) -> CheckRecord {
    CheckRecord {
        state,
        state_changed: changed,
        checked_at: at("2026-12-09 10:00:00"),
        value: Some("57".to_owned()),
        error_code: None,
        sent_at: None,
        retry: None,
        events: Vec::new(),
    }
}

fn event(kind: EventKind) -> NewEvent {
    NewEvent {
        kind,
        value: Some("57".to_owned()),
        error_code: None,
        manual: false,
        sent_count: 2,
        recipient_count: 3,
        rejected_user_ids: vec![7],
    }
}

#[tokio::test]
async fn a_check_writes_the_state_the_value_and_its_events_together() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, _) = seed(&pool, 0).await.unwrap();
    let made = make(&pool, widget, admin, vec![admin]).await.unwrap();
    let mut done = record(State::Met, true);
    done.sent_at = Some(at("2026-12-09 10:00:01"));
    done.events = vec![event(EventKind::Fired)];
    alerts::record(&pool, made.id, &done).await.unwrap();

    let after = alerts::get(&pool, made.id).await.unwrap();
    assert_eq!(after.state, State::Met);
    assert_eq!(after.state_since, Some(at("2026-12-09 10:00:00")));
    assert_eq!(after.last_value.as_deref(), Some("57"));
    assert_eq!(after.last_checked_at, Some(at("2026-12-09 10:00:00")));
    assert_eq!(after.last_sent_at, Some(at("2026-12-09 10:00:01")));
    let events = alerts::events(&pool, made.id, 20).await.unwrap();
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].kind, EventKind::Fired);
    assert_eq!(
        (
            events[0].sent_count,
            events[0].recipient_count,
            &events[0].rejected_user_ids
        ),
        (2, 3, &vec![7])
    );

    // The same state again moves nothing but the check time, and a failed
    // check keeps the last number.
    let mut again = record(State::Met, false);
    again.checked_at = at("2026-12-09 11:00:00");
    again.value = None;
    again.error_code = Some("query_timeout");
    again.retry = Some((at("2026-12-09 11:10:00"), 1));
    alerts::record(&pool, made.id, &again).await.unwrap();
    let after = alerts::get(&pool, made.id).await.unwrap();
    assert_eq!(after.state_since, Some(at("2026-12-09 10:00:00")));
    assert_eq!(after.last_value.as_deref(), Some("57"));
    assert_eq!(after.last_error_code.as_deref(), Some("query_timeout"));
    assert_eq!(after.retry_at, Some(at("2026-12-09 11:10:00")));
    assert_eq!(after.retry_attempt, 1);
    assert_eq!(after.last_sent_at, Some(at("2026-12-09 10:00:01")));
}

#[tokio::test]
async fn a_retry_comes_due_on_its_own_and_a_claim_takes_it() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, _) = seed(&pool, 0).await.unwrap();
    let made = make(&pool, widget, admin, vec![admin]).await.unwrap();
    let mut failed = record(State::Failed, true);
    failed.value = None;
    failed.error_code = Some("source_unavailable");
    failed.retry = Some((at("2026-12-09 10:10:00"), 1));
    alerts::record(&pool, made.id, &failed).await.unwrap();

    // The regular check is at 10:00, already past; move it ahead of the retry.
    sqlx::query("UPDATE alerts SET next_check_at = '2026-12-09 11:00:00'")
        .execute(&pool)
        .await
        .unwrap();
    assert!(
        alerts::due(&pool, at("2026-12-09 10:05:00"), 10)
            .await
            .unwrap()
            .is_empty()
    );
    let due = alerts::due(&pool, at("2026-12-09 10:10:00"), 10)
        .await
        .unwrap();
    assert_eq!((due[0].id, due[0].retry), (made.id, true));

    let now = at("2026-12-09 10:10:00");
    assert!(
        alerts::claim(&pool, made.id, now, at("2026-12-09 12:00:00"))
            .await
            .unwrap()
    );
    let after = alerts::get(&pool, made.id).await.unwrap();
    // The retry is cleared and the regular time stays.
    assert_eq!(after.retry_at, None);
    assert_eq!(after.next_check_at, Some(at("2026-12-09 11:00:00")));
    assert_eq!(after.retry_attempt, 1);
}

#[tokio::test]
async fn events_come_newest_first_and_stop_at_the_limit() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, _) = seed(&pool, 0).await.unwrap();
    let made = make(&pool, widget, admin, vec![admin]).await.unwrap();
    for hour in 1..=25 {
        let mut done = record(State::Met, false);
        done.checked_at = plus_hours(at("2026-12-09 00:00:00"), hour);
        done.events = vec![event(EventKind::Reminded)];
        alerts::record(&pool, made.id, &done).await.unwrap();
    }
    let events = alerts::events(&pool, made.id, 20).await.unwrap();
    assert_eq!(events.len(), 20);
    assert!(events.windows(2).all(|w| w[0].created_at > w[1].created_at));
}

/// Rows in a table; the name is a literal of the tests, never user input.
async fn count(pool: &SqlitePool, table: &'static str) -> i64 {
    let counted = sqlx::query_scalar(AssertSqlSafe(format!("SELECT COUNT(*) FROM {table}")))
        .fetch_one(pool)
        .await;
    counted.unwrap_or(-1)
}

fn plus_hours(time: NaiveDateTime, hours: i64) -> NaiveDateTime {
    DateTime::from_timestamp(time.and_utc().timestamp() + hours * 3600, 0)
        .map(|moment| moment.naive_utc())
        .unwrap_or_default()
}

#[tokio::test]
async fn dashboard_counts_come_from_one_query_per_card() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, _) = seed(&pool, 0).await.unwrap();
    let dashboard: i64 = sqlx::query_scalar("SELECT dashboard_id FROM widgets WHERE id = ?")
        .bind(widget)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(
        alerts::counts_for_dashboard(&pool, dashboard)
            .await
            .unwrap()
            .is_empty()
    );
    let first = make(&pool, widget, admin, vec![admin]).await.unwrap();
    let second = make(&pool, widget, admin, vec![admin]).await.unwrap();
    make(&pool, widget, admin, vec![admin]).await.unwrap();
    alerts::record(&pool, first.id, &record(State::Met, true))
        .await
        .unwrap();
    alerts::record(&pool, second.id, &record(State::Failed, true))
        .await
        .unwrap();
    let counts = alerts::counts_for_dashboard(&pool, dashboard)
        .await
        .unwrap();
    assert_eq!(counts.len(), 1);
    assert_eq!(
        (
            counts[0].widget_id,
            counts[0].count,
            counts[0].met,
            counts[0].failed
        ),
        (widget, 3, 1, 1)
    );
}

#[tokio::test]
async fn deleting_a_card_or_an_alert_takes_its_recipients_and_events() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, _) = seed(&pool, 0).await.unwrap();
    let made = make(&pool, widget, admin, vec![admin]).await.unwrap();
    let mut done = record(State::Met, true);
    done.events = vec![event(EventKind::Fired)];
    alerts::record(&pool, made.id, &done).await.unwrap();

    sqlx::query("DELETE FROM widgets WHERE id = ?")
        .bind(widget)
        .execute(&pool)
        .await
        .unwrap();
    for table in ["alerts", "alert_recipients", "alert_events"] {
        assert_eq!(count(&pool, table).await, 0, "{table}");
    }
    assert!(matches!(
        alerts::delete(&pool, made.id).await,
        Err(StoreError::NotFound)
    ));
}

#[tokio::test]
async fn the_cleanup_removes_history_past_90_days_and_nothing_else() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, _) = seed(&pool, 0).await.unwrap();
    let made = make(&pool, widget, admin, vec![admin]).await.unwrap();
    sqlx::query("INSERT INTO report_schedules (dashboard_id, name, cadence, hour, created_by) VALUES (1, 'r', 'daily', 8, ?)")
        .bind(admin)
        .execute(&pool)
        .await
        .unwrap();
    for age in ["-91 days", "-89 days"] {
        sqlx::query(
            "INSERT INTO alert_events (alert_id, kind, created_at) VALUES (?, 'fired', datetime('now', ?))",
        )
        .bind(made.id)
        .bind(age)
        .execute(&pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO report_runs (schedule_id, trigger, status, started_at) \
             VALUES (1, 'schedule', 'sent', datetime('now', ?))",
        )
        .bind(age)
        .execute(&pool)
        .await
        .unwrap();
    }
    assert_eq!(cleanup::delete_old_history(&pool).await.unwrap(), 2);
    for table in ["alert_events", "report_runs"] {
        assert_eq!(count(&pool, table).await, 1, "{table}");
    }
    assert_eq!(alerts::list(&pool, None).await.unwrap().len(), 1);
}

/// A second card, on a new dashboard in the same folder as `beside`. Returns
/// (dashboard id, widget id).
async fn card_on_a_new_dashboard(pool: &SqlitePool, beside: i64) -> common::TestResult<(i64, i64)> {
    let folder: i64 = sqlx::query_scalar("SELECT folder_id FROM dashboards WHERE id = ?")
        .bind(beside)
        .fetch_one(pool)
        .await?;
    let dashboard = common::dashboard(pool, folder).await?;
    let widget: i64 = sqlx::query_scalar(
        "INSERT INTO widgets (dashboard_id, title, chart_type, sql_query, visual_config_json) \
         VALUES (?, 'other', 'kpi', 'SELECT 1', '{\"x\":null,\"y\":[]}') RETURNING id",
    )
    .bind(dashboard)
    .fetch_one(pool)
    .await?;
    Ok((dashboard, widget))
}

#[tokio::test]
async fn an_alert_reads_with_its_cards_title_dashboard_and_filters() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, widget, _) = seed(&pool, 0).await.unwrap();
    let dashboard: i64 = sqlx::query_scalar("SELECT dashboard_id FROM widgets WHERE id = ?")
        .bind(widget)
        .fetch_one(&pool)
        .await
        .unwrap();
    sqlx::query(
        "UPDATE dashboards SET filters_json = '[{\"name\":\"day\",\"label\":\"اليوم\",\
         \"kind\":\"date\",\"multiple\":false,\"allowed_values\":[]}]' WHERE id = ?",
    )
    .bind(dashboard)
    .execute(&pool)
    .await
    .unwrap();
    let (other_dashboard, other_widget) = card_on_a_new_dashboard(&pool, dashboard).await.unwrap();

    let made = make(&pool, widget, admin, vec![admin]).await.unwrap();
    make(&pool, other_widget, admin, vec![admin]).await.unwrap();
    assert_eq!(made.card_title, "w");
    assert_eq!(made.dashboard_id, dashboard);
    assert_eq!(made.dashboard_filters.len(), 1);
    assert_eq!(made.dashboard_filters[0].label, "اليوم");

    // The title is read from the card each time, not copied onto the alert.
    sqlx::query("UPDATE widgets SET title = 'Orders' WHERE id = ?")
        .bind(widget)
        .execute(&pool)
        .await
        .unwrap();
    let got = alerts::get(&pool, made.id).await.unwrap();
    assert_eq!(got.card_title, "Orders");
    assert_eq!(
        alerts::list(&pool, Some(widget)).await.unwrap(),
        std::slice::from_ref(&got)
    );
    let all = alerts::list(&pool, None).await.unwrap();
    let places: Vec<_> = all
        .iter()
        .map(|alert| {
            (
                alert.card_title.as_str(),
                alert.dashboard_id,
                alert.dashboard_filters.len(),
            )
        })
        .collect();
    assert_eq!(
        places,
        [("Orders", dashboard, 1), ("other", other_dashboard, 0)]
    );
}
