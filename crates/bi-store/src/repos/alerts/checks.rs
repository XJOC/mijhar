//! What the scheduler and a check write: which alerts are due, the claim on
//! one before its check, and the result of the check with its events.

use serde::{Deserialize, Serialize};
use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, SqlitePool};

use super::{Frequency, State};
use crate::error::StoreError;
use crate::json_fields;

/// `alert_events.kind`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum EventKind {
    Fired,
    Reminded,
    Recovered,
    Failed,
    Resumed,
}

/// An event to write with a check: a change of state, a message sent, or a
/// check that failed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewEvent {
    pub kind: EventKind,
    pub value: Option<String>,
    pub error_code: Option<&'static str>,
    pub manual: bool,
    pub sent_count: i64,
    pub recipient_count: i64,
    /// Users whose address the mail server refused.
    pub rejected_user_ids: Vec<i64>,
}

/// An event as read back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Event {
    pub id: i64,
    pub kind: EventKind,
    pub value: Option<String>,
    pub error_code: Option<String>,
    pub manual: bool,
    pub sent_count: i64,
    pub recipient_count: i64,
    pub rejected_user_ids: Vec<i64>,
    pub created_at: NaiveDateTime,
}

#[derive(FromRow)]
struct EventRow {
    id: i64,
    kind: EventKind,
    value_text: Option<String>,
    error_code: Option<String>,
    manual: bool,
    sent_count: i64,
    recipient_count: i64,
    rejected_user_ids_json: String,
    created_at: NaiveDateTime,
}

impl TryFrom<EventRow> for Event {
    type Error = StoreError;

    fn try_from(row: EventRow) -> Result<Self, StoreError> {
        Ok(Self {
            id: row.id,
            kind: row.kind,
            value: row.value_text,
            error_code: row.error_code,
            manual: row.manual,
            sent_count: row.sent_count,
            recipient_count: row.recipient_count,
            rejected_user_ids: json_fields::decode(&row.rejected_user_ids_json)?,
            created_at: row.created_at,
        })
    }
}

/// The newest `limit` events of an alert, newest first.
pub async fn events(
    pool: &SqlitePool,
    alert_id: i64,
    limit: i64,
) -> Result<Vec<Event>, StoreError> {
    let rows: Vec<EventRow> = sqlx::query_as(
        "SELECT id, kind, value_text, error_code, manual, sent_count, recipient_count, \
         rejected_user_ids_json, created_at FROM alert_events \
         WHERE alert_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
    )
    .bind(alert_id)
    .bind(limit)
    .fetch_all(pool)
    .await?;
    rows.into_iter().map(TryInto::try_into).collect()
}

/// An alert whose time has come, whether it is a retry of a failed check,
/// and what the next regular check is worked out from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, FromRow)]
pub struct Due {
    pub id: i64,
    pub retry: bool,
    pub frequency: Frequency,
    pub hour: Option<i64>,
}

/// At most `limit` alerts that are not paused and whose check or retry time
/// is `now` or earlier, the longest waiting first. A retry only counts when
/// the regular check is not due too: that one covers it. Those of a dashboard
/// in the trash are left out before the limit, so they keep no other waiting.
pub async fn due(
    pool: &SqlitePool,
    now: NaiveDateTime,
    limit: i64,
) -> Result<Vec<Due>, StoreError> {
    let rows = sqlx::query_as(
        "SELECT id, NOT COALESCE(next_check_at <= ?1, 0) AS retry, frequency, hour FROM alerts \
         WHERE paused_at IS NULL AND (next_check_at <= ?1 OR retry_at <= ?1) \
           AND EXISTS (SELECT 1 FROM widgets w JOIN dashboards d ON d.id = w.dashboard_id \
                       WHERE w.id = alerts.widget_id) \
         ORDER BY MIN(COALESCE(next_check_at, retry_at), COALESCE(retry_at, next_check_at)), id \
         LIMIT ?2",
    )
    .bind(now)
    .bind(limit)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

/// Takes the alert for a check: writes its next check time and clears the
/// pending retry, so a crash during the check neither repeats the check nor
/// retries it again. `false` when it is no longer due (paused, deleted, or
/// taken already).
pub async fn claim(
    pool: &SqlitePool,
    id: i64,
    now: NaiveDateTime,
    next_check_at: NaiveDateTime,
) -> Result<bool, StoreError> {
    let done = sqlx::query(
        "UPDATE alerts SET \
         next_check_at = CASE WHEN next_check_at <= ?2 THEN ?3 ELSE next_check_at END, \
         retry_at = NULL \
         WHERE id = ?1 AND paused_at IS NULL AND (next_check_at <= ?2 OR retry_at <= ?2)",
    )
    .bind(id)
    .bind(now)
    .bind(next_check_at)
    .execute(pool)
    .await?;
    Ok(done.rows_affected() > 0)
}

/// What one check leaves behind.
#[derive(Debug, Clone)]
pub struct CheckRecord {
    pub state: State,
    /// Whether `state` differs from the stored one, which moves `state_since`.
    pub state_changed: bool,
    pub checked_at: NaiveDateTime,
    /// The number read; `None` when the check failed, which keeps the last one.
    pub value: Option<String>,
    pub error_code: Option<&'static str>,
    /// Set when a message went out.
    pub sent_at: Option<NaiveDateTime>,
    /// A failed check to repeat: when, and which attempt that will be.
    pub retry: Option<(NaiveDateTime, i64)>,
    pub events: Vec<NewEvent>,
}

/// Unversioned checks can change retries only on installations without field protection.
pub async fn record(pool: &SqlitePool, id: i64, check: &CheckRecord) -> Result<(), StoreError> {
    save_check(pool, id, check, None).await
}

/// Save the check and its events even if the original access revision expired.
pub async fn record_at(
    pool: &SqlitePool,
    id: i64,
    check: &CheckRecord,
    revision: i64,
) -> Result<(), StoreError> {
    save_check(pool, id, check, Some(revision)).await
}

async fn save_check(
    pool: &SqlitePool,
    id: i64,
    check: &CheckRecord,
    revision: Option<i64>,
) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let done = sqlx::query(
        "UPDATE alerts SET state = ?2, \
         state_since = CASE WHEN ?3 THEN ?4 ELSE state_since END, \
         last_value_text = COALESCE(?5, last_value_text), last_checked_at = ?4, \
         last_error_code = ?6, last_sent_at = COALESCE(?7, last_sent_at) WHERE id = ?1",
    )
    .bind(id)
    .bind(check.state)
    .bind(check.state_changed)
    .bind(check.checked_at)
    .bind(&check.value)
    .bind(check.error_code)
    .bind(check.sent_at)
    .execute(&mut *tx)
    .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    for event in &check.events {
        sqlx::query(
            "INSERT INTO alert_events (alert_id, kind, value_text, error_code, manual, \
             sent_count, recipient_count, rejected_user_ids_json, created_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(id)
        .bind(event.kind)
        .bind(&event.value)
        .bind(event.error_code)
        .bind(event.manual)
        .bind(event.sent_count)
        .bind(event.recipient_count)
        .bind(json_fields::encode(&event.rejected_user_ids)?)
        .bind(check.checked_at)
        .execute(&mut *tx)
        .await?;
    }
    let (retry_at, attempt) = check.retry.map_or((None, 0), |(at, n)| (Some(at), n));
    sqlx::query(
        "UPDATE alerts SET retry_at = ?2, retry_attempt = ?3 \
         WHERE id = ?1 AND paused_at IS NULL AND ( \
             ?4 = (SELECT revision FROM field_state WHERE id = 1) \
             OR (?4 IS NULL AND NOT EXISTS (SELECT 1 FROM field_sources)))",
    )
    .bind(id)
    .bind(retry_at)
    .bind(attempt)
    .bind(revision)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}
