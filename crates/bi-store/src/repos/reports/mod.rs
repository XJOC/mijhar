//! Scheduled reports: a dashboard sent by mail at a fixed time, with the
//! users who receive it. This file is the report's definition and its
//! recipients; `runs` is what the scheduler and a send write.
//!
//! Times are UTC, truncated to seconds, as `datetime('now')` writes them.

mod cadence;
mod runs;

pub use cadence::{Cadence, Weekdays};
pub use runs::*;

use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, Sqlite, SqliteExecutor, SqlitePool, Transaction};

use super::alerts::{MAX_RECIPIENTS, Recipient};
use super::{public_links::require_unprotected, widgets};
use crate::error::StoreError;
use crate::json_fields::{self, PublicFilters};

/// Reports the instance may have.
pub const MAX_REPORTS: i64 = 200;

/// A `report_schedules` row; the JSON columns are read through their types.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Report {
    pub id: i64,
    pub dashboard_id: i64,
    pub name: String,
    pub cadence: Cadence,
    pub weekdays: Weekdays,
    /// 1 to 28, or -1 for the last day; set exactly when `cadence` is monthly.
    pub month_day: Option<i64>,
    pub hour: i64,
    pub filters: PublicFilters,
    /// Cards left out of the report. A card added later is in it.
    pub hidden_widgets: Vec<i64>,
    pub paused_at: Option<NaiveDateTime>,
    pub next_run_at: Option<NaiveDateTime>,
    pub retry_at: Option<NaiveDateTime>,
    pub retry_attempt: i64,
    pub created_by: i64,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

#[derive(FromRow)]
struct ReportRow {
    id: i64,
    dashboard_id: i64,
    name: String,
    cadence: Cadence,
    weekdays: Weekdays,
    month_day: Option<i64>,
    hour: i64,
    filters_json: String,
    hidden_widgets_json: String,
    paused_at: Option<NaiveDateTime>,
    next_run_at: Option<NaiveDateTime>,
    retry_at: Option<NaiveDateTime>,
    retry_attempt: i64,
    created_by: i64,
    created_at: NaiveDateTime,
    updated_at: NaiveDateTime,
}

impl TryFrom<ReportRow> for Report {
    type Error = StoreError;

    fn try_from(row: ReportRow) -> Result<Self, StoreError> {
        Ok(Self {
            id: row.id,
            dashboard_id: row.dashboard_id,
            name: row.name,
            cadence: row.cadence,
            weekdays: row.weekdays,
            month_day: row.month_day,
            hour: row.hour,
            filters: json_fields::decode(&row.filters_json)?,
            hidden_widgets: json_fields::decode(&row.hidden_widgets_json)?,
            paused_at: row.paused_at,
            next_run_at: row.next_run_at,
            retry_at: row.retry_at,
            retry_attempt: row.retry_attempt,
            created_by: row.created_by,
            created_at: row.created_at,
            updated_at: row.updated_at,
        })
    }
}

/// What an admin writes. The run times are not here: the first one is
/// worked out by the caller, the rest belong to the scheduler.
#[derive(Debug, Clone)]
pub struct ReportInput {
    pub dashboard_id: i64,
    pub name: String,
    pub cadence: Cadence,
    pub weekdays: Weekdays,
    pub month_day: Option<i64>,
    pub hour: i64,
    pub filters: PublicFilters,
    pub hidden_widgets: Vec<i64>,
    pub paused: bool,
    /// When the next send is due, worked out by the caller. A paused report
    /// has none, whatever is given here.
    pub next_run_at: NaiveDateTime,
    pub recipients: Vec<i64>,
}

/// Take the write lock before checking the destination so a move to the trash
/// cannot slip between validation and the write. The foreign key also accepts
/// trashed dashboards.
async fn begin_save(
    pool: &SqlitePool,
    input: &ReportInput,
    id: Option<i64>,
) -> Result<Transaction<'static, Sqlite>, StoreError> {
    if input.recipients.len() > MAX_RECIPIENTS {
        return Err(StoreError::Conflict);
    }
    let mut tx = widgets::begin_save(pool).await?;
    let previous = sqlx::query_scalar(
        "SELECT (SELECT dashboard_id FROM report_schedules WHERE id = ?)
         FROM dashboards WHERE id = ?",
    )
    .bind(id)
    .bind(input.dashboard_id)
    .fetch_one(&mut *tx)
    .await?;
    require_unprotected(&mut tx, input.dashboard_id, previous).await?;
    Ok(tx)
}

/// Stores a report and its recipients in one transaction. A missing
/// dashboard or user is `NotFound`; the 201st report, or more than 50
/// recipients, is `Conflict`.
pub async fn create(
    pool: &SqlitePool,
    input: &ReportInput,
    created_by: i64,
) -> Result<Report, StoreError> {
    let mut tx = begin_save(pool, input, None).await?;
    let id: Option<i64> = sqlx::query_scalar(
        "INSERT INTO report_schedules (dashboard_id, name, cadence, weekdays, month_day, hour, \
         filters_json, hidden_widgets_json, paused_at, next_run_at, created_by) \
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, \
                CASE WHEN ?9 THEN datetime('now') END, \
                CASE WHEN ?9 THEN NULL ELSE ?10 END, ?11 \
         WHERE (SELECT COUNT(*) FROM report_schedules) < ?12 \
         RETURNING id",
    )
    .bind(input.dashboard_id)
    .bind(&input.name)
    .bind(input.cadence)
    .bind(input.weekdays)
    .bind(input.month_day)
    .bind(input.hour)
    .bind(json_fields::encode(&input.filters)?)
    .bind(json_fields::encode(&input.hidden_widgets)?)
    .bind(input.paused)
    .bind(input.next_run_at)
    .bind(created_by)
    .bind(MAX_REPORTS)
    .fetch_optional(&mut *tx)
    .await?;
    let id = id.ok_or(StoreError::Conflict)?;
    finish_save(tx, id, &input.recipients).await
}

/// Replaces the definition and the recipients. Whoever stays in the list
/// keeps their `left_at`: the admin does not bring back a user who stopped
/// the report. The runs stay; the next send is the new one, and a pending
/// retry of the old definition is dropped.
pub async fn update(pool: &SqlitePool, id: i64, input: &ReportInput) -> Result<Report, StoreError> {
    let mut tx = begin_save(pool, input, Some(id)).await?;
    let done = sqlx::query(
        "UPDATE report_schedules SET dashboard_id = ?1, name = ?2, cadence = ?3, weekdays = ?4, \
         month_day = ?5, hour = ?6, filters_json = ?7, hidden_widgets_json = ?8, \
         paused_at = CASE WHEN ?9 THEN COALESCE(paused_at, datetime('now')) END, \
         next_run_at = CASE WHEN ?9 THEN NULL ELSE ?10 END, \
         retry_at = NULL, retry_attempt = 0, updated_at = datetime('now') \
         WHERE id = ?11 \
           AND EXISTS (SELECT 1 FROM dashboards d WHERE d.id = report_schedules.dashboard_id)",
    )
    .bind(input.dashboard_id)
    .bind(&input.name)
    .bind(input.cadence)
    .bind(input.weekdays)
    .bind(input.month_day)
    .bind(input.hour)
    .bind(json_fields::encode(&input.filters)?)
    .bind(json_fields::encode(&input.hidden_widgets)?)
    .bind(input.paused)
    .bind(input.next_run_at)
    .bind(id)
    .execute(&mut *tx)
    .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    sqlx::query(
        "DELETE FROM report_recipients \
         WHERE schedule_id = ? AND user_id NOT IN (SELECT value FROM json_each(?))",
    )
    .bind(id)
    .bind(json_fields::encode(&input.recipients)?)
    .execute(&mut *tx)
    .await?;
    finish_save(tx, id, &input.recipients).await
}

/// New users join; a user already in the list is left as they are.
async fn finish_save(
    mut tx: Transaction<'_, Sqlite>,
    schedule_id: i64,
    user_ids: &[i64],
) -> Result<Report, StoreError> {
    for user_id in user_ids {
        sqlx::query("INSERT OR IGNORE INTO report_recipients (schedule_id, user_id) VALUES (?, ?)")
            .bind(schedule_id)
            .bind(user_id)
            .execute(&mut *tx)
            .await?;
    }
    // A move after commit must not turn a successful save into NotFound.
    let report = read(&mut *tx, schedule_id).await?;
    tx.commit().await?;
    Ok(report)
}

/// The reports of the dashboards that are not in the trash, with `$rest`
/// appended.
macro_rules! select_reports {
    ($rest:literal) => {
        concat!(
            "SELECT s.* FROM report_schedules s JOIN dashboards d ON d.id = s.dashboard_id ",
            $rest
        )
    };
}

pub async fn get(pool: &SqlitePool, id: i64) -> Result<Report, StoreError> {
    read(pool, id).await
}

async fn read(executor: impl SqliteExecutor<'_>, id: i64) -> Result<Report, StoreError> {
    let row: Option<ReportRow> = sqlx::query_as(select_reports!("WHERE s.id = ?"))
        .bind(id)
        .fetch_optional(executor)
        .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

/// By name, then id. The instance holds at most `MAX_REPORTS`, so the list
/// is read whole.
pub async fn list(pool: &SqlitePool) -> Result<Vec<Report>, StoreError> {
    let rows: Vec<ReportRow> = sqlx::query_as(select_reports!("ORDER BY s.name, s.id"))
        .fetch_all(pool)
        .await?;
    rows.into_iter().map(TryInto::try_into).collect()
}

/// How many reports there are, those of a dashboard in the trash included, as
/// `MAX_REPORTS` counts them.
pub async fn count(pool: &SqlitePool) -> Result<i64, StoreError> {
    let count = sqlx::query_scalar("SELECT COUNT(*) FROM report_schedules")
        .fetch_one(pool)
        .await?;
    Ok(count)
}

/// Its recipients and its runs go with it.
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM report_schedules WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

/// The report's recipients by name, at most `MAX_RECIPIENTS`.
pub async fn recipients(pool: &SqlitePool, schedule_id: i64) -> Result<Vec<Recipient>, StoreError> {
    let rows = sqlx::query_as(
        "SELECT r.user_id, u.name, u.email, u.role, u.is_active, r.left_at \
         FROM report_recipients r JOIN user_accounts u ON u.id = r.user_id \
         WHERE r.schedule_id = ? ORDER BY u.name, u.email",
    )
    .bind(schedule_id)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

/// The name of the report a user receives, for the page that confirms they
/// stop it. A user who is not a recipient, or a report that is not there, is
/// `NotFound`: the answer does not say which.
pub async fn name_for_recipient(
    pool: &SqlitePool,
    schedule_id: i64,
    user_id: i64,
) -> Result<String, StoreError> {
    let name = sqlx::query_scalar(
        "SELECT s.name FROM report_schedules s \
         JOIN report_recipients r ON r.schedule_id = s.id \
         WHERE s.id = ? AND r.user_id = ?",
    )
    .bind(schedule_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?;
    name.ok_or(StoreError::NotFound)
}

/// Stops the mail to one recipient. Doing it twice is the same as once.
pub async fn leave(pool: &SqlitePool, schedule_id: i64, user_id: i64) -> Result<(), StoreError> {
    let done = sqlx::query(
        "UPDATE report_recipients SET left_at = COALESCE(left_at, datetime('now')) \
         WHERE schedule_id = ? AND user_id = ?",
    )
    .bind(schedule_id)
    .bind(user_id)
    .execute(pool)
    .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}
