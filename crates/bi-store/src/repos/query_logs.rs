//! `query_logs`: one row written per run, and the reads of the log screen.

mod around;
mod facets;
mod filter;
mod groups;
#[cfg(test)]
mod plan_tests;
mod row;
mod runs;

use sqlx::{SqliteExecutor, SqlitePool};

use crate::error::StoreError;
use crate::models::{QuerySource, QueryStatus};

pub use around::{Around, read as around};
pub use facets::{DatabaseRuns, Facets, UserRuns};
pub use filter::{GroupKey, LogFilter, UserFilter};
pub use groups::{Figures, Group};
pub use row::{CardColumns, CardRef, DatabaseRef, Tick};
pub use runs::{Cursor, Run, Sort, count, page};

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

/// The log by group, with the counts behind its filters.
#[derive(Debug, Clone)]
pub struct Overview {
    pub groups: Vec<Group>,
    pub facets: Facets,
}

/// Read in one transaction, so every figure is of the same moment.
pub async fn overview(pool: &SqlitePool, filter: &LogFilter) -> Result<Overview, StoreError> {
    let mut tx = pool.begin().await?;
    let groups = groups::read(&mut tx, filter).await?;
    let facets = facets::read(&mut tx, filter).await?;
    tx.commit().await?;
    Ok(Overview { groups, facets })
}

/// A missing project, user or widget is `NotFound`.
pub async fn insert<'e>(
    pool: impl SqliteExecutor<'e>,
    log: &NewQueryLog,
) -> Result<(), StoreError> {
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
