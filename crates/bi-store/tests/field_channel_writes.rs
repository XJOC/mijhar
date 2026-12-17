mod common;

use std::time::Duration;

use bi_store::StoreError;
use bi_store::json_fields::{AlertValue, NoColumn, PublicFilters};
use bi_store::repos::alerts::{self, AlertInput, Frequency, Op, Repeat};
use bi_store::repos::reports::{self, Cadence, ReportInput, Weekdays};
use bi_store::repos::{public_links, users};
use common::TestResult;
use sqlx::SqlitePool;

struct Drafts {
    admin: i64,
    secondary: i64,
    alert: AlertInput,
    report: ReportInput,
}

async fn drafts(pool: &SqlitePool) -> TestResult<Drafts> {
    let admin = users::create_admin(pool, "a@example.test", "Admin")
        .await?
        .id;
    let main = common::project(pool, "main").await?.id;
    let secondary = common::project(pool, "secondary").await?.id;
    let folder = common::folder(pool, "Reports").await?;
    let dashboard_id = common::dashboard(pool, folder.id).await?;
    let widget_id = common::card(pool, dashboard_id, None, main).await?;
    let hidden = common::card(pool, dashboard_id, None, secondary).await?;
    let alert = AlertInput {
        widget_id,
        name: "Threshold".into(),
        value: AlertValue::Card(NoColumn {}),
        op: Op::Gt,
        limit: Some("1".into()),
        filters: PublicFilters::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: false,
        next_check_at: Default::default(),
        recipients: vec![admin],
    };
    let report = ReportInput {
        dashboard_id,
        name: "Daily".into(),
        cadence: Cadence::Daily,
        weekdays: Weekdays::NONE,
        month_day: None,
        hour: 8,
        filters: PublicFilters::default(),
        hidden_widgets: vec![hidden],
        paused: false,
        next_run_at: Default::default(),
        recipients: vec![admin],
    };
    Ok(Drafts {
        admin,
        secondary,
        alert,
        report,
    })
}

#[tokio::test]
async fn writes_waiting_for_activation_check_the_committed_secondary_source() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let Drafts {
        admin,
        secondary,
        alert,
        report,
    } = drafts(&pool).await?;
    let board = report.dashboard_id;
    let filters = PublicFilters::default();
    let old = format!("{:064x}", 1);
    let new = format!("{:064x}", 2);
    assert!(
        public_links::create(&pool, board, &old, &filters, admin)
            .await?
            .is_some()
    );

    let mut activation = pool.begin_with("BEGIN IMMEDIATE").await?;
    sqlx::query("INSERT INTO field_sources(project_id, source_revision) VALUES (?, 1)")
        .bind(secondary)
        .execute(&mut *activation)
        .await?;
    let attempts = async {
        tokio::join!(
            public_links::create(&pool, board, &new, &filters, admin),
            reports::create(&pool, &report, admin),
            alerts::create(&pool, &alert, admin),
        )
    };
    tokio::pin!(attempts);
    assert!(
        tokio::time::timeout(Duration::from_millis(50), &mut attempts)
            .await
            .is_err()
    );
    activation.commit().await?;
    let (link, schedule, check) = attempts.await;
    assert!(matches!(link, Err(StoreError::NotFound)));
    assert!(matches!(schedule, Err(StoreError::NotFound)));
    assert!(matches!(check, Err(StoreError::NotFound)));
    assert!(public_links::list(&pool, None).await?.is_empty());
    assert_eq!(reports::count(&pool).await?, 0);
    assert_eq!(alerts::count(&pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn paused_channels_cannot_be_resumed_or_moved_but_allow_leave_and_delete() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let Drafts {
        admin,
        secondary,
        mut alert,
        mut report,
    } = drafts(&pool).await?;
    let a = alerts::create(&pool, &alert, admin).await?.id;
    let r = reports::create(&pool, &report, admin).await?.id;
    sqlx::query("INSERT INTO field_sources(project_id, source_revision) VALUES (?, 1)")
        .bind(secondary)
        .execute(&pool)
        .await?;
    let saved_alert = alerts::get(&pool, a).await?;
    let saved_report = reports::get(&pool, r).await?;
    assert!(saved_alert.paused_at.is_some() && saved_report.paused_at.is_some());
    let recipient = common::viewer(&pool, "new@example.test").await?.id;
    alert.recipients = vec![recipient];
    report.recipients = vec![recipient];
    assert!(matches!(
        alerts::update(&pool, a, &alert).await,
        Err(StoreError::NotFound)
    ));
    assert!(matches!(
        reports::update(&pool, r, &report).await,
        Err(StoreError::NotFound)
    ));

    check_moves(&pool, admin, a, r, &alert, &report).await?;
    assert_eq!(alerts::get(&pool, a).await?, saved_alert);
    assert_eq!(reports::get(&pool, r).await?, saved_report);
    alerts::leave(&pool, a, admin).await?;
    reports::leave(&pool, r, admin).await?;
    for recipients in [
        alerts::recipients(&pool, a).await?,
        reports::recipients(&pool, r).await?,
    ] {
        assert_eq!(recipients.len(), 1);
        assert_eq!(recipients[0].user_id, admin);
        assert!(recipients[0].left_at.is_some());
    }
    alerts::delete(&pool, a).await?;
    reports::delete(&pool, r).await?;
    Ok(())
}

async fn check_moves(
    pool: &SqlitePool,
    admin: i64,
    a: i64,
    r: i64,
    alert: &AlertInput,
    report: &ReportInput,
) -> TestResult<()> {
    let folder = common::folder(pool, "Open").await?;
    let board = common::dashboard(pool, folder.id).await?;
    let project = common::project(pool, "open").await?;
    let widget = common::card(pool, board, None, project.id).await?;
    let mut open_alert = alert.clone();
    open_alert.widget_id = widget;
    let mut open_report = report.clone();
    open_report.dashboard_id = board;
    open_report.hidden_widgets.clear();
    let other_a = alerts::create(pool, &open_alert, admin).await?;
    let other_r = reports::create(pool, &open_report, admin).await?;
    assert!(matches!(
        alerts::update(pool, a, &open_alert).await,
        Err(StoreError::NotFound)
    ));
    assert!(matches!(
        reports::update(pool, r, &open_report).await,
        Err(StoreError::NotFound)
    ));
    assert!(matches!(
        alerts::update(pool, other_a.id, alert).await,
        Err(StoreError::NotFound)
    ));
    assert!(matches!(
        reports::update(pool, other_r.id, report).await,
        Err(StoreError::NotFound)
    ));
    assert_eq!(alerts::get(pool, other_a.id).await?, other_a);
    assert_eq!(reports::get(pool, other_r.id).await?, other_r);
    Ok(())
}
