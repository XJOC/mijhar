//! One `query_logs` row per run that reached the engine. A cache hit is not a
//! run, so it is not written.

use bi_engine::executor::{Execution, Status};
use bi_store::models::{QuerySource, QueryStatus};
use bi_store::repos::query_logs::{self, NewQueryLog};
use sqlx::SqlitePool;

/// Who ran what; the outcome comes from the `Execution`.
#[derive(Debug, Clone, Copy)]
pub struct RunContext {
    /// `None` for a run nobody signed in made, such as a public link's.
    pub user_id: Option<i64>,
    pub project_id: i64,
    pub widget_id: Option<i64>,
    pub source: QuerySource,
}

/// A failed write is logged and dropped: the user still gets the result.
pub async fn write(pool: &SqlitePool, run: RunContext, execution: &Execution) {
    let log = NewQueryLog {
        user_id: run.user_id,
        project_id: run.project_id,
        widget_id: run.widget_id,
        source: run.source,
        duration_ms: i64::try_from(execution.duration.as_millis()).unwrap_or(i64::MAX),
        row_count: i64::try_from(execution.rows).unwrap_or(i64::MAX),
        status: status(execution.status),
        error_code: execution.error.as_ref().map(|error| error.code()),
    };
    if let Err(error) = query_logs::insert(pool, &log).await {
        tracing::warn!(project_id = run.project_id, %error, "query log not written");
    }
}

fn status(status: Status) -> QueryStatus {
    match status {
        Status::Ok => QueryStatus::Ok,
        Status::Truncated => QueryStatus::Truncated,
        Status::Timeout => QueryStatus::Timeout,
        Status::Blocked => QueryStatus::Blocked,
        Status::Error => QueryStatus::Error,
    }
}
