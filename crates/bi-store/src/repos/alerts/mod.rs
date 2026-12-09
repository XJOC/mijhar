//! Alerts: a condition on one number of a card, checked on a schedule, with
//! the users who receive the mail when it holds. This file is the alert's
//! definition and its recipients; `checks` is what the scheduler and a check
//! write.
//!
//! Times are UTC, truncated to seconds, as `datetime('now')` writes them.

mod checks;
pub use checks::*;

use serde::{Deserialize, Serialize};
use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, Sqlite, SqlitePool, Transaction};

use crate::error::StoreError;
use crate::json_fields::{self, AlertValue, PublicFilters};
use crate::models::Role;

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

/// A recipient with what the send needs to decide whether to mail them.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct Recipient {
    pub user_id: i64,
    pub name: String,
    pub email: String,
    pub role: Role,
    pub is_active: bool,
    /// When the user stopped the alert from the email.
    pub left_at: Option<NaiveDateTime>,
}

/// Stores an alert and its recipients in one transaction. A missing card or
/// user is `NotFound`; the 201st alert, or more than 50 recipients, is
/// `Conflict`.
pub async fn create(
    pool: &SqlitePool,
    input: &AlertInput,
    created_by: i64,
) -> Result<Alert, StoreError> {
    if input.recipients.len() > MAX_RECIPIENTS {
        return Err(StoreError::Conflict);
    }
    let mut tx = pool.begin().await?;
    let id: Option<i64> = sqlx::query_scalar(
        "INSERT INTO alerts (widget_id, name, value_json, op, limit_text, filters_json, \
         frequency, hour, repeat, paused_at, next_check_at, created_by) \
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, \
                CASE WHEN ?10 THEN datetime('now') END, \
                CASE WHEN ?10 THEN NULL ELSE ?11 END, ?12 \
         WHERE (SELECT COUNT(*) FROM alerts) < ?13 \
         RETURNING id",
    )
    .bind(input.widget_id)
    .bind(&input.name)
    .bind(json_fields::encode(&input.value)?)
    .bind(input.op)
    .bind(&input.limit)
    .bind(json_fields::encode(&input.filters)?)
    .bind(input.frequency)
    .bind(input.hour)
    .bind(input.repeat)
    .bind(input.paused)
    .bind(input.next_check_at)
    .bind(created_by)
    .bind(MAX_ALERTS)
    .fetch_optional(&mut *tx)
    .await?;
    let id = id.ok_or(StoreError::Conflict)?;
    add_recipients(&mut tx, id, &input.recipients).await?;
    tx.commit().await?;
    get(pool, id).await
}

/// Replaces the definition and the recipients. Whoever stays in the list
/// keeps their `left_at`: the admin does not bring back a user who stopped
/// the alert. The state and the history stay; the next check is the new one.
pub async fn update(pool: &SqlitePool, id: i64, input: &AlertInput) -> Result<Alert, StoreError> {
    if input.recipients.len() > MAX_RECIPIENTS {
        return Err(StoreError::Conflict);
    }
    let mut tx = pool.begin().await?;
    let done = sqlx::query(
        "UPDATE alerts SET widget_id = ?1, name = ?2, value_json = ?3, op = ?4, limit_text = ?5, \
         filters_json = ?6, frequency = ?7, hour = ?8, repeat = ?9, \
         paused_at = CASE WHEN ?10 THEN COALESCE(paused_at, datetime('now')) END, \
         next_check_at = CASE WHEN ?10 THEN NULL ELSE ?11 END, \
         retry_at = NULL, retry_attempt = 0, updated_at = datetime('now') WHERE id = ?12",
    )
    .bind(input.widget_id)
    .bind(&input.name)
    .bind(json_fields::encode(&input.value)?)
    .bind(input.op)
    .bind(&input.limit)
    .bind(json_fields::encode(&input.filters)?)
    .bind(input.frequency)
    .bind(input.hour)
    .bind(input.repeat)
    .bind(input.paused)
    .bind(input.next_check_at)
    .bind(id)
    .execute(&mut *tx)
    .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    sqlx::query(
        "DELETE FROM alert_recipients \
         WHERE alert_id = ? AND user_id NOT IN (SELECT value FROM json_each(?))",
    )
    .bind(id)
    .bind(json_fields::encode(&input.recipients)?)
    .execute(&mut *tx)
    .await?;
    add_recipients(&mut tx, id, &input.recipients).await?;
    tx.commit().await?;
    get(pool, id).await
}

/// New users join; a user already in the list is left as they are.
async fn add_recipients(
    tx: &mut Transaction<'_, Sqlite>,
    alert_id: i64,
    user_ids: &[i64],
) -> Result<(), StoreError> {
    for user_id in user_ids {
        sqlx::query("INSERT OR IGNORE INTO alert_recipients (alert_id, user_id) VALUES (?, ?)")
            .bind(alert_id)
            .bind(user_id)
            .execute(&mut **tx)
            .await?;
    }
    Ok(())
}

pub async fn get(pool: &SqlitePool, id: i64) -> Result<Alert, StoreError> {
    let row: Option<AlertRow> = sqlx::query_as("SELECT * FROM alerts WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

/// By name, then id; `widget_id` narrows the list to one card's alerts. The
/// instance holds at most `MAX_ALERTS`, so the list is read whole.
pub async fn list(pool: &SqlitePool, widget_id: Option<i64>) -> Result<Vec<Alert>, StoreError> {
    let rows: Vec<AlertRow> = sqlx::query_as(
        "SELECT * FROM alerts WHERE (?1 IS NULL OR widget_id = ?1) ORDER BY name, id",
    )
    .bind(widget_id)
    .fetch_all(pool)
    .await?;
    rows.into_iter().map(TryInto::try_into).collect()
}

/// Its recipients and its events go with it.
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM alerts WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

/// The alert's recipients by name, at most `MAX_RECIPIENTS`.
pub async fn recipients(pool: &SqlitePool, alert_id: i64) -> Result<Vec<Recipient>, StoreError> {
    let rows = sqlx::query_as(
        "SELECT r.user_id, u.name, u.email, u.role, u.is_active, r.left_at \
         FROM alert_recipients r JOIN users u ON u.id = r.user_id \
         WHERE r.alert_id = ? ORDER BY u.name, u.email",
    )
    .bind(alert_id)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

/// The name of the alert a user receives, for the page that confirms they
/// stop it. A user who is not a recipient, or an alert that is not there, is
/// `NotFound`: the answer does not say which.
pub async fn name_for_recipient(
    pool: &SqlitePool,
    alert_id: i64,
    user_id: i64,
) -> Result<String, StoreError> {
    let name = sqlx::query_scalar(
        "SELECT a.name FROM alerts a JOIN alert_recipients r ON r.alert_id = a.id \
         WHERE a.id = ? AND r.user_id = ?",
    )
    .bind(alert_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?;
    name.ok_or(StoreError::NotFound)
}

/// Stops the mail to one recipient. Doing it twice is the same as once.
pub async fn leave(pool: &SqlitePool, alert_id: i64, user_id: i64) -> Result<(), StoreError> {
    let done = sqlx::query(
        "UPDATE alert_recipients SET left_at = COALESCE(left_at, datetime('now')) \
         WHERE alert_id = ? AND user_id = ?",
    )
    .bind(alert_id)
    .bind(user_id)
    .execute(pool)
    .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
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
