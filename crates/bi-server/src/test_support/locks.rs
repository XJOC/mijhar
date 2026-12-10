//! What an admin sets on a dashboard that others see or receive.

use bi_store::json_fields::{AlertValue, NoColumn, PublicFilters};
use bi_store::repos::alerts::{self, AlertInput, Frequency, Op, Repeat};
use bi_store::repos::public_links;
use bi_store::repos::reports::{self, Cadence, ReportInput, Weekdays};
use sqlx::SqlitePool;
use sqlx::types::chrono::NaiveDateTime;

pub async fn public_link(pool: &SqlitePool, dashboard_id: i64, admin: i64) {
    let hash = format!("{dashboard_id:064x}");
    public_links::create(pool, dashboard_id, &hash, &PublicFilters::default(), admin)
        .await
        .unwrap();
}

pub async fn alert_on(pool: &SqlitePool, widget_id: i64, admin: i64) {
    let input = AlertInput {
        widget_id,
        name: "Watched".to_owned(),
        value: AlertValue::Card(NoColumn {}),
        op: Op::Rows,
        limit: None,
        filters: PublicFilters::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: true,
        next_check_at: NaiveDateTime::default(),
        recipients: vec![admin],
    };
    alerts::create(pool, &input, admin).await.unwrap();
}

pub async fn schedule_on(pool: &SqlitePool, dashboard_id: i64, admin: i64) {
    let input = ReportInput {
        dashboard_id,
        name: "Weekly".to_owned(),
        cadence: Cadence::Daily,
        weekdays: Weekdays::from_days(&[0]).unwrap(),
        month_day: None,
        hour: 8,
        filters: PublicFilters::default(),
        hidden_widgets: Vec::new(),
        paused: true,
        next_run_at: NaiveDateTime::default(),
        recipients: vec![admin],
    };
    reports::create(pool, &input, admin).await.unwrap();
}
