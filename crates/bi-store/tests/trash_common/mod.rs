//! A folder, a database and a user with dashboards, questions, reports and
//! alerts on them, for the trash tests.

// Each test binary compiles this module but uses only some of its helpers.
#![allow(dead_code)]

use bi_store::StoreError;
use bi_store::json_fields::{AlertValue, NoColumn, PublicFilters, VisualConfig};
use bi_store::models::ChartType;
use bi_store::repos::alerts::{self, AlertInput, Frequency, Op, Repeat};
use bi_store::repos::questions;
use bi_store::repos::reports::{self, Cadence, ReportInput, Weekdays};
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;
use sqlx::types::chrono::NaiveDateTime;

use crate::common;

pub struct Place {
    pub folder: i64,
    pub database: i64,
    pub user: i64,
}

pub async fn place(pool: &SqlitePool) -> common::TestResult<Place> {
    Ok(Place {
        folder: common::folder(pool, "f").await?.id,
        database: common::project(pool, "p").await?.id,
        user: common::viewer(pool, "u@x.com").await?.id,
    })
}

pub fn card(place: &Place) -> WidgetInput {
    WidgetInput {
        question_id: None,
        tab_id: None,
        title: "c".to_owned(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 1".to_owned(),
        body: None,
        visual_config: VisualConfig::default(),
        rows_sql: None,
        position: 0,
        width: 2,
        height: 2,
        project_id: Some(place.database),
        builder: None,
    }
}

pub async fn saved(pool: &SqlitePool, place: &Place, title: &str) -> common::TestResult<i64> {
    let input = questions::QuestionInput {
        folder_id: place.folder,
        project_id: place.database,
        title: title.to_owned(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 1".to_owned(),
        builder: None,
        rows_sql: None,
        visual_config: VisualConfig::default(),
        filters: Vec::new(),
    };
    Ok(questions::create(pool, &input).await?.id)
}

pub fn at(text: &str) -> common::TestResult<NaiveDateTime> {
    Ok(NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S")?)
}

/// A report and an alert on `dashboard` and its card, both due at `due`.
pub async fn watched(
    pool: &SqlitePool,
    place: &Place,
    (dashboard, widget): (i64, i64),
    due: &str,
) -> common::TestResult<(i64, i64)> {
    let report = ReportInput {
        dashboard_id: dashboard,
        name: "r".to_owned(),
        cadence: Cadence::Daily,
        weekdays: Weekdays::from_days(&[0]).ok_or(StoreError::InvalidInput)?,
        month_day: None,
        hour: 8,
        filters: PublicFilters::default(),
        hidden_widgets: Vec::new(),
        paused: false,
        next_run_at: at(due)?,
        recipients: vec![place.user],
    };
    let alert = AlertInput {
        widget_id: widget,
        name: "a".to_owned(),
        value: AlertValue::Card(NoColumn {}),
        op: Op::Rows,
        limit: None,
        filters: PublicFilters::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: false,
        next_check_at: at(due)?,
        recipients: vec![place.user],
    };
    Ok((
        reports::create(pool, &report, place.user).await?.id,
        alerts::create(pool, &alert, place.user).await?.id,
    ))
}

/// A dashboard with one card.
pub async fn board(pool: &SqlitePool, place: &Place) -> common::TestResult<(i64, i64)> {
    let dashboard = common::dashboard(pool, place.folder).await?;
    let widget = widgets::create(pool, dashboard, &card(place)).await?;
    Ok((dashboard, widget.id))
}

pub fn not_found<T: std::fmt::Debug>(result: Result<T, StoreError>) -> bool {
    matches!(result, Err(StoreError::NotFound))
}

/// A paused alert on the card.
pub async fn alerts_on(pool: &SqlitePool, place: &Place, widget: i64) -> common::TestResult<()> {
    let alert = AlertInput {
        widget_id: widget,
        name: "a".to_owned(),
        value: AlertValue::Card(NoColumn {}),
        op: Op::Rows,
        limit: None,
        filters: PublicFilters::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: true,
        next_check_at: NaiveDateTime::default(),
        recipients: vec![place.user],
    };
    alerts::create(pool, &alert, place.user).await?;
    Ok(())
}
