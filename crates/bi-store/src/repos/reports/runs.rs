//! What the scheduler and a send write: which reports are due, the claim on
//! one before its send, and the run that records how the send went.

use serde::{Deserialize, Serialize};
use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, SqlitePool};

use super::{Cadence, Weekdays};
use crate::error::StoreError;
use crate::json_fields::{self, FailedWidget, PublicFilters};

/// `report_runs.trigger`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum RunTrigger {
    /// Its time came.
    Schedule,
    /// An admin asked; `next_run_at` does not move.
    Manual,
    /// The time set after a failure came.
    Retry,
}

/// `report_runs.status`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum RunStatus {
    Sending,
    Sent,
    /// Sent, without a card that failed.
    Partial,
    Failed,
    /// Found more than six hours late, so not sent.
    Missed,
}

/// A run as read back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Run {
    pub id: i64,
    pub schedule_id: i64,
    pub trigger: RunTrigger,
    pub status: RunStatus,
    pub error_code: Option<String>,
    pub failed_widgets: Vec<FailedWidget>,
    pub rejected_user_ids: Vec<i64>,
    pub sent_count: i64,
    pub recipient_count: i64,
    /// The dates the relative filters came to, so "how it arrived" can draw
    /// the same message again.
    pub resolved_filters: PublicFilters,
    pub started_at: NaiveDateTime,
    pub finished_at: Option<NaiveDateTime>,
}

#[derive(FromRow)]
struct RunRow {
    id: i64,
    schedule_id: i64,
    trigger: RunTrigger,
    status: RunStatus,
    error_code: Option<String>,
    failed_widgets_json: String,
    rejected_user_ids_json: String,
    sent_count: i64,
    recipient_count: i64,
    resolved_filters_json: String,
    started_at: NaiveDateTime,
    finished_at: Option<NaiveDateTime>,
}

impl TryFrom<RunRow> for Run {
    type Error = StoreError;

    fn try_from(row: RunRow) -> Result<Self, StoreError> {
        Ok(Self {
            id: row.id,
            schedule_id: row.schedule_id,
            trigger: row.trigger,
            status: row.status,
            error_code: row.error_code,
            failed_widgets: json_fields::decode(&row.failed_widgets_json)?,
            rejected_user_ids: json_fields::decode(&row.rejected_user_ids_json)?,
            sent_count: row.sent_count,
            recipient_count: row.recipient_count,
            resolved_filters: json_fields::decode(&row.resolved_filters_json)?,
            started_at: row.started_at,
            finished_at: row.finished_at,
        })
    }
}

const RUN_COLUMNS: &str = "id, schedule_id, trigger, status, error_code, failed_widgets_json, \
     rejected_user_ids_json, sent_count, recipient_count, resolved_filters_json, started_at, \
     finished_at";

/// A report whose time has come: whether it is a retry of a failed send, the
/// time it was due, and what the next regular send is worked out from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, FromRow)]
pub struct Due {
    pub id: i64,
    pub retry: bool,
    /// The regular time that passed; `None` for a retry that is not also a
    /// regular send, which is never "late".
    pub due_at: Option<NaiveDateTime>,
    pub cadence: Cadence,
    pub weekdays: Weekdays,
    pub month_day: Option<i64>,
    pub hour: i64,
}

/// At most `limit` reports that are not paused and whose send or retry time
/// is `now` or earlier, the longest waiting first. A retry only counts when
/// the regular send is not due too: that one covers it. Those of a dashboard
/// in the trash are left out before the limit, so they keep no other waiting.
pub async fn due(
    pool: &SqlitePool,
    now: NaiveDateTime,
    limit: i64,
) -> Result<Vec<Due>, StoreError> {
    let rows = sqlx::query_as(
        "SELECT id, NOT COALESCE(next_run_at <= ?1, 0) AS retry, \
         CASE WHEN next_run_at <= ?1 THEN next_run_at END AS due_at, \
         cadence, weekdays, month_day, hour FROM report_schedules \
         WHERE paused_at IS NULL AND (next_run_at <= ?1 OR retry_at <= ?1) \
           AND EXISTS (SELECT 1 FROM dashboards d WHERE d.id = report_schedules.dashboard_id) \
         ORDER BY MIN(COALESCE(next_run_at, retry_at), COALESCE(retry_at, next_run_at)), id \
         LIMIT ?2",
    )
    .bind(now)
    .bind(limit)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

/// Takes the report for a send: writes its next send time and clears the
/// pending retry, so a crash during the send neither repeats it nor retries
/// it again. Returns `false` without changing either time if the report is
/// no longer due or its dashboard went to the trash since `due`.
pub async fn claim(
    pool: &SqlitePool,
    id: i64,
    now: NaiveDateTime,
    next_run_at: NaiveDateTime,
) -> Result<bool, StoreError> {
    let done = sqlx::query(
        "UPDATE report_schedules SET \
         next_run_at = CASE WHEN next_run_at <= ?2 THEN ?3 ELSE next_run_at END, \
         retry_at = NULL \
         WHERE id = ?1 AND paused_at IS NULL AND (next_run_at <= ?2 OR retry_at <= ?2) \
           AND EXISTS (SELECT 1 FROM dashboards d WHERE d.id = report_schedules.dashboard_id)",
    )
    .bind(id)
    .bind(now)
    .bind(next_run_at)
    .execute(pool)
    .await?;
    Ok(done.rows_affected() > 0)
}

/// Opens a run as `sending` and returns its id.
pub async fn start_run(
    pool: &SqlitePool,
    schedule_id: i64,
    trigger: RunTrigger,
    started_at: NaiveDateTime,
    resolved_filters: &PublicFilters,
) -> Result<i64, StoreError> {
    let id = sqlx::query_scalar(
        "INSERT INTO report_runs (schedule_id, trigger, status, resolved_filters_json, started_at) \
         VALUES (?, ?, 'sending', ?, ?) RETURNING id",
    )
    .bind(schedule_id)
    .bind(trigger)
    .bind(json_fields::encode(resolved_filters)?)
    .bind(started_at)
    .fetch_one(pool)
    .await?;
    Ok(id)
}

/// Records a regular send that came too late, as a run that sent nothing.
pub async fn record_missed(
    pool: &SqlitePool,
    schedule_id: i64,
    at: NaiveDateTime,
) -> Result<(), StoreError> {
    sqlx::query(
        "INSERT INTO report_runs (schedule_id, trigger, status, started_at, finished_at) \
         VALUES (?1, 'schedule', 'missed', ?2, ?2)",
    )
    .bind(schedule_id)
    .bind(at)
    .execute(pool)
    .await?;
    Ok(())
}

/// How a run ended.
#[derive(Debug, Clone)]
pub struct RunEnd {
    pub status: RunStatus,
    pub error_code: Option<&'static str>,
    pub failed_widgets: Vec<FailedWidget>,
    /// Users whose address the mail server refused.
    pub rejected_user_ids: Vec<i64>,
    pub sent_count: i64,
    pub recipient_count: i64,
    pub finished_at: NaiveDateTime,
    /// A failed send to repeat: when, and which attempt that will be. A run
    /// that did not fail resets the retries.
    pub retry: Option<(NaiveDateTime, i64)>,
}

/// Unversioned runs can change retries only on installations without field protection.
pub async fn finish_run(
    pool: &SqlitePool,
    run_id: i64,
    end: &RunEnd,
    touches_retry: bool,
) -> Result<(), StoreError> {
    save_run(pool, run_id, end, touches_retry, None).await
}

/// Pass the original access revision for scheduled sends and retries.
/// Manual runs and runs missing their revision finish without touching the schedule.
pub async fn finish_run_at(
    pool: &SqlitePool,
    run_id: i64,
    end: &RunEnd,
    retry_revision: Option<i64>,
) -> Result<(), StoreError> {
    save_run(pool, run_id, end, retry_revision.is_some(), retry_revision).await
}

async fn save_run(
    pool: &SqlitePool,
    run_id: i64,
    end: &RunEnd,
    touches_retry: bool,
    revision: Option<i64>,
) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let schedule_id: Option<i64> = sqlx::query_scalar(
        "UPDATE report_runs SET status = ?2, error_code = ?3, failed_widgets_json = ?4, \
         rejected_user_ids_json = ?5, sent_count = ?6, recipient_count = ?7, finished_at = ?8 \
         WHERE id = ?1 RETURNING schedule_id",
    )
    .bind(run_id)
    .bind(end.status)
    .bind(end.error_code)
    .bind(json_fields::encode(&end.failed_widgets)?)
    .bind(json_fields::encode(&end.rejected_user_ids)?)
    .bind(end.sent_count)
    .bind(end.recipient_count)
    .bind(end.finished_at)
    .fetch_optional(&mut *tx)
    .await?;
    let schedule_id = schedule_id.ok_or(StoreError::NotFound)?;
    if touches_retry {
        let (retry_at, attempt) = end.retry.map_or((None, 0), |(at, n)| (Some(at), n));
        sqlx::query(
            "UPDATE report_schedules SET retry_at = ?2, retry_attempt = ?3 \
             WHERE id = ?1 AND paused_at IS NULL AND ( \
                 ?4 = (SELECT revision FROM field_state WHERE id = 1) \
                 OR (?4 IS NULL AND NOT EXISTS (SELECT 1 FROM field_sources)))",
        )
        .bind(schedule_id)
        .bind(retry_at)
        .bind(attempt)
        .bind(revision)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(())
}

/// The newest `limit` runs of a report, newest first.
pub async fn runs(pool: &SqlitePool, schedule_id: i64, limit: i64) -> Result<Vec<Run>, StoreError> {
    let sql = format!(
        "SELECT {RUN_COLUMNS} FROM report_runs WHERE schedule_id = ? \
         ORDER BY started_at DESC, id DESC LIMIT ?"
    );
    let rows: Vec<RunRow> = sqlx::query_as(sqlx::AssertSqlSafe(sql))
        .bind(schedule_id)
        .bind(limit)
        .fetch_all(pool)
        .await?;
    rows.into_iter().map(TryInto::try_into).collect()
}

/// One run of one report; a run of another report is `NotFound`.
pub async fn run(pool: &SqlitePool, schedule_id: i64, run_id: i64) -> Result<Run, StoreError> {
    let sql = format!("SELECT {RUN_COLUMNS} FROM report_runs WHERE schedule_id = ? AND id = ?");
    let row: Option<RunRow> = sqlx::query_as(sqlx::AssertSqlSafe(sql))
        .bind(schedule_id)
        .bind(run_id)
        .fetch_optional(pool)
        .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

/// The latest run of every report that has one, in one query.
pub async fn last_runs(pool: &SqlitePool) -> Result<Vec<Run>, StoreError> {
    let sql = format!(
        "SELECT {RUN_COLUMNS} FROM report_runs \
         WHERE id IN (SELECT MAX(id) FROM report_runs GROUP BY schedule_id)"
    );
    let rows: Vec<RunRow> = sqlx::query_as(sqlx::AssertSqlSafe(sql))
        .fetch_all(pool)
        .await?;
    rows.into_iter().map(TryInto::try_into).collect()
}

/// Whether a run of this report has been `sending` since `since`. An older
/// one is a send that never finished, which must not block the next.
pub async fn is_sending(
    pool: &SqlitePool,
    schedule_id: i64,
    since: NaiveDateTime,
) -> Result<bool, StoreError> {
    let found = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM report_runs \
         WHERE schedule_id = ? AND status = 'sending' AND started_at >= ?)",
    )
    .bind(schedule_id)
    .bind(since)
    .fetch_one(pool)
    .await?;
    Ok(found)
}
