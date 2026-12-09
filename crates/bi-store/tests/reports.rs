mod common;

use bi_store::StoreError;
use bi_store::json_fields::{FailedWidget, PublicFilters};
use bi_store::models::Role;
use bi_store::repos::reports::{
    self, Cadence, MAX_REPORTS, Report, ReportInput, RunEnd, RunStatus, RunTrigger, Weekdays,
};
use bi_store::repos::{alerts::MAX_RECIPIENTS, cleanup, users};
use sqlx::types::chrono::NaiveDateTime;
use sqlx::{AssertSqlSafe, SqlitePool};

fn at(text: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S").unwrap_or_default()
}

/// An admin, a dashboard, and viewers to receive mail. Returns
/// (admin id, dashboard id, viewer ids).
async fn seed(pool: &SqlitePool, viewers: usize) -> common::TestResult<(i64, i64, Vec<i64>)> {
    let admin = users::create(pool, "admin@x.com", "Maker", Role::Admin).await?;
    let project = common::project(pool, "alpha").await?;
    let folder = common::folder(pool, project.id, "Sales").await?;
    let dashboard = common::dashboard(pool, folder.id).await?;
    let mut ids = Vec::new();
    for n in 0..viewers {
        ids.push(common::viewer(pool, &format!("v{n}@x.com")).await?.id);
    }
    Ok((admin.id, dashboard, ids))
}

fn input(dashboard_id: i64, recipients: Vec<i64>) -> ReportInput {
    ReportInput {
        dashboard_id,
        name: "Weekly sales".to_owned(),
        cadence: Cadence::Weekly,
        weekdays: Weekdays::from_days(&[0]).unwrap_or(Weekdays::NONE),
        month_day: None,
        hour: 8,
        filters: PublicFilters([("from".to_owned(), vec!["@day:7".to_owned()])].into()),
        hidden_widgets: vec![3, 5],
        paused: false,
        next_run_at: at("2026-12-13 05:00:00"),
        recipients,
    }
}

async fn make(
    pool: &SqlitePool,
    dashboard: i64,
    admin: i64,
    to: Vec<i64>,
) -> Result<Report, StoreError> {
    reports::create(pool, &input(dashboard, to), admin).await
}

#[tokio::test]
async fn a_report_is_stored_with_its_recipients_and_json_columns() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, dashboard, viewers) = seed(&pool, 2).await.unwrap();
    let made = make(&pool, dashboard, admin, viewers.clone())
        .await
        .unwrap();
    assert_eq!(made.cadence, Cadence::Weekly);
    assert_eq!(made.weekdays.days(), [0]);
    assert_eq!(made.hidden_widgets, [3, 5]);
    assert_eq!(made.filters.0["from"], ["@day:7"]);
    assert_eq!(made.next_run_at, Some(at("2026-12-13 05:00:00")));
    assert_eq!(
        (made.paused_at, made.retry_at, made.retry_attempt),
        (None, None, 0)
    );
    assert_eq!(reports::get(&pool, made.id).await.unwrap(), made);
    let who = reports::recipients(&pool, made.id).await.unwrap();
    assert_eq!(who.iter().map(|r| r.user_id).collect::<Vec<_>>(), viewers);

    sqlx::query("UPDATE report_schedules SET hidden_widgets_json = '{\"a\":1}'")
        .execute(&pool)
        .await
        .unwrap();
    assert!(reports::get(&pool, made.id).await.is_err());
}

#[tokio::test]
async fn the_schema_ties_the_days_to_the_cadence_columns() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, dashboard, _) = seed(&pool, 0).await.unwrap();
    let mut monthly = input(dashboard, vec![admin]);
    monthly.cadence = Cadence::Monthly;
    monthly.weekdays = Weekdays::NONE;
    monthly.month_day = Some(-1);
    assert!(reports::create(&pool, &monthly, admin).await.is_ok());
    monthly.month_day = Some(29);
    assert!(reports::create(&pool, &monthly, admin).await.is_err());
    let mut late = input(dashboard, vec![admin]);
    late.hour = 24;
    assert!(reports::create(&pool, &late, admin).await.is_err());
}

#[tokio::test]
async fn the_instance_holds_200_reports_and_a_report_50_recipients() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, dashboard, viewers) = seed(&pool, MAX_RECIPIENTS + 1).await.unwrap();
    let too_many = reports::create(&pool, &input(dashboard, viewers.clone()), admin).await;
    assert!(matches!(too_many, Err(StoreError::Conflict)));
    let fifty = viewers[..MAX_RECIPIENTS].to_vec();
    assert!(
        reports::create(&pool, &input(dashboard, fifty), admin)
            .await
            .is_ok()
    );
    // Nothing from the refused write is left behind.
    assert_eq!(reports::list(&pool).await.unwrap().len(), 1);

    for _ in 1..MAX_REPORTS {
        make(&pool, dashboard, admin, vec![admin]).await.unwrap();
    }
    let one_more = reports::create(&pool, &input(dashboard, vec![admin]), admin).await;
    assert!(matches!(one_more, Err(StoreError::Conflict)));
}

#[tokio::test]
async fn an_update_keeps_who_left_and_drops_who_was_removed() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, dashboard, v) = seed(&pool, 3).await.unwrap();
    let made = make(&pool, dashboard, admin, v.clone()).await.unwrap();
    reports::leave(&pool, made.id, v[0]).await.unwrap();
    reports::leave(&pool, made.id, v[0]).await.unwrap();
    sqlx::query("UPDATE report_schedules SET retry_at = ?, retry_attempt = 1")
        .bind(at("2026-12-13 05:10:00"))
        .execute(&pool)
        .await
        .unwrap();

    let mut change = input(dashboard, vec![v[0], v[2]]);
    change.name = "Renamed".to_owned();
    let updated = reports::update(&pool, made.id, &change).await.unwrap();
    assert_eq!(
        (
            updated.name.as_str(),
            updated.retry_at,
            updated.retry_attempt
        ),
        ("Renamed", None, 0)
    );
    let who = reports::recipients(&pool, made.id).await.unwrap();
    assert_eq!(
        who.iter().map(|r| r.user_id).collect::<Vec<_>>(),
        [v[0], v[2]]
    );
    assert!(who[0].left_at.is_some() && who[1].left_at.is_none());

    change.paused = true;
    let paused = reports::update(&pool, made.id, &change).await.unwrap();
    assert!(paused.paused_at.is_some() && paused.next_run_at.is_none());
    assert!(matches!(
        reports::update(&pool, 999, &change).await,
        Err(StoreError::NotFound)
    ));
}

#[tokio::test]
async fn the_page_that_stops_a_report_answers_only_its_recipient() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, dashboard, v) = seed(&pool, 2).await.unwrap();
    let made = make(&pool, dashboard, admin, vec![v[0]]).await.unwrap();
    assert_eq!(
        reports::name_for_recipient(&pool, made.id, v[0])
            .await
            .unwrap(),
        "Weekly sales"
    );
    for (id, user) in [(made.id, v[1]), (999, v[0])] {
        assert!(matches!(
            reports::name_for_recipient(&pool, id, user).await,
            Err(StoreError::NotFound)
        ));
        assert!(matches!(
            reports::leave(&pool, id, user).await,
            Err(StoreError::NotFound)
        ));
    }
}

#[tokio::test]
async fn due_reports_come_oldest_first_and_skip_paused_and_future_ones() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, dashboard, _) = seed(&pool, 0).await.unwrap();
    let mut ids = Vec::new();
    for (name, when) in [
        ("newer", "2026-12-09 07:00:00"),
        ("older", "2026-12-09 06:00:00"),
        ("future", "2026-12-09 09:00:00"),
    ] {
        let mut wanted = input(dashboard, vec![admin]);
        wanted.name = name.to_owned();
        wanted.next_run_at = at(when);
        ids.push(reports::create(&pool, &wanted, admin).await.unwrap().id);
    }
    let mut paused = input(dashboard, vec![admin]);
    paused.paused = true;
    reports::create(&pool, &paused, admin).await.unwrap();

    let now = at("2026-12-09 08:00:00");
    let due = reports::due(&pool, now, 10).await.unwrap();
    assert_eq!(
        due.iter().map(|d| d.id).collect::<Vec<_>>(),
        [ids[1], ids[0]]
    );
    assert_eq!(due[0].due_at, Some(at("2026-12-09 06:00:00")));
    assert!(!due[0].retry && due[0].cadence == Cadence::Weekly && due[0].hour == 8);
    assert_eq!(reports::due(&pool, now, 1).await.unwrap().len(), 1);
}

#[tokio::test]
async fn a_claim_moves_the_next_send_once_and_a_retry_is_due_on_its_own() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, dashboard, _) = seed(&pool, 0).await.unwrap();
    let made = make(&pool, dashboard, admin, vec![admin]).await.unwrap();
    let now = at("2026-12-13 05:00:30");
    let next = at("2026-12-20 05:00:00");
    assert!(reports::claim(&pool, made.id, now, next).await.unwrap());
    assert!(!reports::claim(&pool, made.id, now, next).await.unwrap());
    assert_eq!(
        reports::get(&pool, made.id).await.unwrap().next_run_at,
        Some(next)
    );
    assert!(reports::due(&pool, now, 10).await.unwrap().is_empty());

    sqlx::query("UPDATE report_schedules SET retry_at = ?, retry_attempt = 1")
        .bind(at("2026-12-13 05:10:00"))
        .execute(&pool)
        .await
        .unwrap();
    let retry_time = at("2026-12-13 05:10:30");
    let due = reports::due(&pool, retry_time, 10).await.unwrap();
    assert_eq!((due.len(), due[0].retry, due[0].due_at), (1, true, None));
    assert!(
        reports::claim(&pool, made.id, retry_time, at("2030-01-01 00:00:00"))
            .await
            .unwrap()
    );
    let after = reports::get(&pool, made.id).await.unwrap();
    // A retry takes the retry only: the regular time stays where it was.
    assert_eq!((after.next_run_at, after.retry_at), (Some(next), None));
}

fn end(status: RunStatus) -> RunEnd {
    RunEnd {
        status,
        error_code: None,
        failed_widgets: Vec::new(),
        rejected_user_ids: Vec::new(),
        sent_count: 0,
        recipient_count: 0,
        finished_at: at("2026-12-13 05:00:09"),
        retry: None,
    }
}

#[tokio::test]
async fn a_run_is_opened_sending_and_closed_with_its_counts() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, dashboard, _) = seed(&pool, 0).await.unwrap();
    let made = make(&pool, dashboard, admin, vec![admin]).await.unwrap();
    let started = at("2026-12-13 05:00:01");
    let resolved = PublicFilters([("from".to_owned(), vec!["2026-12-06".to_owned()])].into());
    let id = reports::start_run(&pool, made.id, RunTrigger::Schedule, started, &resolved)
        .await
        .unwrap();
    let open = reports::run(&pool, made.id, id).await.unwrap();
    assert_eq!((open.status, open.finished_at), (RunStatus::Sending, None));
    assert_eq!(open.resolved_filters, resolved);
    assert!(
        reports::is_sending(&pool, made.id, at("2026-12-13 04:00:00"))
            .await
            .unwrap()
    );
    assert!(
        !reports::is_sending(&pool, made.id, at("2026-12-13 06:00:00"))
            .await
            .unwrap()
    );

    let mut done = end(RunStatus::Partial);
    done.failed_widgets = vec![FailedWidget {
        widget_id: 4,
        code: "query_timeout".to_owned(),
    }];
    done.rejected_user_ids = vec![admin];
    done.sent_count = 2;
    done.recipient_count = 3;
    done.retry = Some((at("2026-12-13 05:10:00"), 1));
    reports::finish_run(&pool, id, &done, true).await.unwrap();
    let closed = reports::run(&pool, made.id, id).await.unwrap();
    assert_eq!(
        (closed.status, closed.sent_count, closed.recipient_count),
        (RunStatus::Partial, 2, 3)
    );
    assert_eq!(closed.failed_widgets, done.failed_widgets);
    assert_eq!(closed.rejected_user_ids, [admin]);
    let report = reports::get(&pool, made.id).await.unwrap();
    assert_eq!(
        (report.retry_at, report.retry_attempt),
        (Some(at("2026-12-13 05:10:00")), 1)
    );
    assert!(
        !reports::is_sending(&pool, made.id, at("2026-12-13 04:00:00"))
            .await
            .unwrap()
    );

    // A manual run does not touch the report's own retry.
    let manual = reports::start_run(&pool, made.id, RunTrigger::Manual, started, &resolved)
        .await
        .unwrap();
    reports::finish_run(&pool, manual, &end(RunStatus::Sent), false)
        .await
        .unwrap();
    assert_eq!(reports::get(&pool, made.id).await.unwrap().retry_attempt, 1);
    assert!(matches!(
        reports::finish_run(&pool, 999, &end(RunStatus::Sent), true).await,
        Err(StoreError::NotFound)
    ));
}

#[tokio::test]
async fn runs_list_newest_first_with_the_latest_of_each_report_and_old_ones_are_cleaned() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, dashboard, _) = seed(&pool, 0).await.unwrap();
    let a = make(&pool, dashboard, admin, vec![admin]).await.unwrap();
    let b = make(&pool, dashboard, admin, vec![admin]).await.unwrap();
    for day in 1..=3 {
        reports::record_missed(&pool, a.id, at(&format!("2026-12-0{day} 05:00:00")))
            .await
            .unwrap();
    }
    reports::record_missed(&pool, b.id, at("2026-12-01 05:00:00"))
        .await
        .unwrap();
    let listed = reports::runs(&pool, a.id, 2).await.unwrap();
    assert_eq!(listed.len(), 2);
    assert_eq!(listed[0].started_at, at("2026-12-03 05:00:00"));
    assert_eq!(listed[0].status, RunStatus::Missed);
    assert_eq!(listed[0].finished_at, Some(listed[0].started_at));
    let latest = reports::last_runs(&pool).await.unwrap();
    assert_eq!(latest.len(), 2);
    assert!(matches!(
        reports::run(&pool, b.id, listed[0].id).await,
        Err(StoreError::NotFound)
    ));

    // They are 2026 dates: far older than 90 days from the real clock.
    assert_eq!(cleanup::delete_old_history(&pool).await.unwrap(), 0);
    sqlx::query("UPDATE report_runs SET started_at = datetime('now', '-91 days') WHERE id = ?")
        .bind(listed[1].id)
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(cleanup::delete_old_history(&pool).await.unwrap(), 1);
}

#[tokio::test]
async fn deleting_a_report_takes_its_recipients_and_runs() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (admin, dashboard, _) = seed(&pool, 0).await.unwrap();
    let made = make(&pool, dashboard, admin, vec![admin]).await.unwrap();
    reports::record_missed(&pool, made.id, at("2026-12-01 05:00:00"))
        .await
        .unwrap();
    reports::delete(&pool, made.id).await.unwrap();
    for table in ["report_recipients", "report_runs"] {
        let left: i64 = sqlx::query_scalar(AssertSqlSafe(format!("SELECT COUNT(*) FROM {table}")))
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(left, 0, "{table}");
    }
    assert!(matches!(
        reports::delete(&pool, made.id).await,
        Err(StoreError::NotFound)
    ));
}
