//! `query_logs`: one row written per run, and the reads of the log screen.

mod filter;
#[cfg(test)]
mod plan_tests;
mod row;
mod runs;

use sqlx::SqlitePool;

use crate::error::StoreError;
use crate::models::{QuerySource, QueryStatus};

pub use filter::{GroupKey, LogFilter, UserFilter};
pub use row::{CardColumns, CardRef, DatabaseRef};
pub use runs::{Cursor, Run, Sort, count, get, page};

/// One run of a query, as `query_logs` records it.
#[derive(Debug, Clone)]
pub struct NewQueryLog {
    pub user_id: Option<i64>,
    pub project_id: i64,
    pub widget_id: Option<i64>,
    pub source: QuerySource,
    pub duration_ms: i64,
    pub row_count: i64,
    pub status: QueryStatus,
    /// The stable `code()` of the error, never its message.
    pub error_code: Option<&'static str>,
}

/// A missing project, user or widget is `NotFound`.
pub async fn insert(pool: &SqlitePool, log: &NewQueryLog) -> Result<(), StoreError> {
    sqlx::query(
        "INSERT INTO query_logs (user_id, project_id, widget_id, source, duration_ms, \
         row_count, status, error_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(log.user_id)
    .bind(log.project_id)
    .bind(log.widget_id)
    .bind(log.source)
    .bind(log.duration_ms)
    .bind(log.row_count)
    .bind(log.status)
    .bind(log.error_code)
    .execute(pool)
    .await?;
    Ok(())
}
