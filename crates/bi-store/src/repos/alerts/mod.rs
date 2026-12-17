//! Alerts: a condition on one number of a card, checked on a schedule, with
//! the users who receive the mail when it holds. This file is the alert's
//! definition; `recipients` is who it is mailed to, and `checks` is what the
//! scheduler and a check write.
//!
//! Times are UTC, truncated to seconds, as `datetime('now')` writes them.

mod authorized;
mod checks;
mod recipients;
pub use authorized::*;
pub use checks::*;
pub use recipients::*;

use serde::{Deserialize, Serialize};
use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, SqlitePool};

use crate::error::StoreError;
use crate::json_fields::{self, AlertValue, DashboardFilter, PublicFilters};

/// Alerts the instance may have.
pub const MAX_ALERTS: i64 = 200;
/// Recipients one alert may have.
pub const MAX_RECIPIENTS: usize = 50;

/// How the number is judged. `Rows` holds when the card returns any row.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum Op {
    Gt,
    Lt,
    Rows,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum Frequency {
    Hourly,
    Daily,
}

/// What happens while the condition keeps holding: nothing more, or one
/// reminder a day.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum Repeat {
    Once,
    Daily,
}

/// Where the alert stands after its last check.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum State {
    New,
    Ok,
    Met,
    Failed,
}

/// Every alert with what its card and dashboard say about it, read in one
/// query so that a list needs none per alert.
macro_rules! select_alerts {
    ($rest:literal) => {
        concat!(
            "SELECT a.*, w.title AS card_title, w.dashboard_id, \
             d.filters_json AS dashboard_filters_json FROM alerts a \
             JOIN cards w ON w.id = a.widget_id \
             JOIN dashboards d ON d.id = w.dashboard_id ",
            $rest
        )
    };
}

/// An `alerts` row; the JSON columns are read through their structs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Alert {
    pub id: i64,
    pub widget_id: i64,
    pub name: String,
    pub value: AlertValue,
    pub op: Op,
    /// A decimal number as text; `None` exactly when `op` is `Rows`.
    pub limit: Option<String>,
    pub filters: PublicFilters,
    pub frequency: Frequency,
    /// Set exactly when `frequency` is `Daily`.
    pub hour: Option<i64>,
    pub repeat: Repeat,
    pub state: State,
    pub state_since: Option<NaiveDateTime>,
    pub last_value: Option<String>,
    pub last_checked_at: Option<NaiveDateTime>,
    pub last_error_code: Option<String>,
    pub last_sent_at: Option<NaiveDateTime>,
    pub paused_at: Option<NaiveDateTime>,
    pub next_check_at: Option<NaiveDateTime>,
    pub retry_at: Option<NaiveDateTime>,
    pub retry_attempt: i64,
    pub created_by: i64,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
    /// The title of the card as it is now.
    pub card_title: String,
    /// The dashboard that holds the card.
    pub dashboard_id: i64,
    /// That dashboard's filters; `filters` holds values by their names.
    pub dashboard_filters: Vec<DashboardFilter>,
}

#[derive(FromRow)]
struct AlertRow {
    id: i64,
    widget_id: i64,
    name: String,
    value_json: String,
    op: Op,
    limit_text: Option<String>,
    filters_json: String,
    frequency: Frequency,
    hour: Option<i64>,
    repeat: Repeat,
    state: State,
    state_since: Option<NaiveDateTime>,
    last_value_text: Option<String>,
    last_checked_at: Option<NaiveDateTime>,
    last_error_code: Option<String>,
    last_sent_at: Option<NaiveDateTime>,
    paused_at: Option<NaiveDateTime>,
    next_check_at: Option<NaiveDateTime>,
    retry_at: Option<NaiveDateTime>,
    retry_attempt: i64,
    created_by: i64,
    created_at: NaiveDateTime,
    updated_at: NaiveDateTime,
    card_title: String,
    dashboard_id: i64,
    dashboard_filters_json: String,
}

impl TryFrom<AlertRow> for Alert {
    type Error = StoreError;

    fn try_from(row: AlertRow) -> Result<Self, StoreError> {
        Ok(Self {
            id: row.id,
            widget_id: row.widget_id,
            name: row.name,
            value: json_fields::decode(&row.value_json)?,
            op: row.op,
            limit: row.limit_text,
            filters: json_fields::decode(&row.filters_json)?,
            frequency: row.frequency,
            hour: row.hour,
            repeat: row.repeat,
            state: row.state,
            state_since: row.state_since,
            last_value: row.last_value_text,
            last_checked_at: row.last_checked_at,
            last_error_code: row.last_error_code,
            last_sent_at: row.last_sent_at,
            paused_at: row.paused_at,
            next_check_at: row.next_check_at,
            retry_at: row.retry_at,
            retry_attempt: row.retry_attempt,
            created_by: row.created_by,
            created_at: row.created_at,
            updated_at: row.updated_at,
            card_title: row.card_title,
            dashboard_id: row.dashboard_id,
            dashboard_filters: json_fields::decode(&row.dashboard_filters_json)?,
        })
    }
}

/// What an admin writes. The state and the check times are not here: they
/// belong to the checks, except the first one, which the caller works out.
#[derive(Debug, Clone)]
pub struct AlertInput {
    pub widget_id: i64,
    pub name: String,
    pub value: AlertValue,
    pub op: Op,
    pub limit: Option<String>,
    pub filters: PublicFilters,
    pub frequency: Frequency,
    pub hour: Option<i64>,
    pub repeat: Repeat,
    pub paused: bool,
    /// When the next check is due, worked out by the caller. A paused alert
    /// has none, whatever is given here.
    pub next_check_at: NaiveDateTime,
    pub recipients: Vec<i64>,
}

pub async fn get(pool: &SqlitePool, id: i64) -> Result<Alert, StoreError> {
    let row: Option<AlertRow> = sqlx::query_as(select_alerts!("WHERE a.id = ?"))
        .bind(id)
        .fetch_optional(pool)
        .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

/// By name, then id; `widget_id` narrows the list to one card's alerts. The
/// instance holds at most `MAX_ALERTS`, so the list is read whole.
pub async fn list(pool: &SqlitePool, widget_id: Option<i64>) -> Result<Vec<Alert>, StoreError> {
    let rows: Vec<AlertRow> = sqlx::query_as(select_alerts!(
        "WHERE (?1 IS NULL OR a.widget_id = ?1) ORDER BY a.name, a.id"
    ))
    .bind(widget_id)
    .fetch_all(pool)
    .await?;
    rows.into_iter().map(TryInto::try_into).collect()
}

/// How many alerts there are, those of a dashboard in the trash included, as
/// `MAX_ALERTS` counts them.
pub async fn count(pool: &SqlitePool) -> Result<i64, StoreError> {
    let count = sqlx::query_scalar("SELECT COUNT(*) FROM alerts")
        .fetch_one(pool)
        .await?;
    Ok(count)
}

/// What a dashboard shows on each card that has alerts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, FromRow)]
pub struct CardAlerts {
    pub widget_id: i64,
    pub count: i64,
    pub met: i64,
    pub failed: i64,
}

/// The alerts of every card of a dashboard, in one query.
pub async fn counts_for_dashboard(
    pool: &SqlitePool,
    dashboard_id: i64,
) -> Result<Vec<CardAlerts>, StoreError> {
    let rows = sqlx::query_as(
        "SELECT a.widget_id, COUNT(*) AS count, \
         COALESCE(SUM(a.state = 'met'), 0) AS met, COALESCE(SUM(a.state = 'failed'), 0) AS failed \
         FROM alerts a JOIN widgets w ON w.id = a.widget_id \
         WHERE w.dashboard_id = ? GROUP BY a.widget_id",
    )
    .bind(dashboard_id)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}
