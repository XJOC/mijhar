//! The log run by run: one page at a time, and the runs around one of them.

use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, QueryBuilder, Sqlite, SqliteExecutor, SqlitePool};

use super::filter::LogFilter;
use super::row::{CARD_COLUMNS, CARD_JOINS, CardColumns, DatabaseRef};
use crate::error::StoreError;
use crate::models::{QuerySource, QueryStatus};

/// One run with the names its ids stand for.
#[derive(Debug, Clone, FromRow)]
pub struct Run {
    pub id: i64,
    pub created_at: NaiveDateTime,
    pub status: QueryStatus,
    pub error_code: Option<String>,
    pub source: QuerySource,
    pub duration_ms: i64,
    pub row_count: i64,
    /// `None` for a run nobody signed in made, or one whose user is gone.
    pub user_id: Option<i64>,
    pub user_name: Option<String>,
    pub user_email: Option<String>,
    #[sqlx(flatten)]
    pub database: DatabaseRef,
    #[sqlx(flatten)]
    pub card: CardColumns,
}

/// The order of a page: newest first, or longest first.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Sort {
    Time,
    Duration,
}

/// The last run of a page, after which the next one starts.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Cursor {
    pub duration_ms: i64,
    pub created_at: NaiveDateTime,
    pub id: i64,
}

/// How many runs the filter lets through.
pub async fn count(pool: &SqlitePool, filter: &LogFilter) -> Result<i64, StoreError> {
    let mut query = QueryBuilder::new("");
    push_count(&mut query, filter);
    Ok(query.build_query_scalar().fetch_one(pool).await?)
}

/// Up to `limit` runs after `after`, in the order of `sort`.
pub async fn page(
    pool: &SqlitePool,
    filter: &LogFilter,
    sort: Sort,
    after: Option<Cursor>,
    limit: u32,
) -> Result<Vec<Run>, StoreError> {
    let mut query = QueryBuilder::new("");
    push_page(&mut query, filter, sort, after, limit);
    Ok(query.build_query_as().fetch_all(pool).await?)
}

/// One run by id, whatever its age.
pub(super) async fn get(executor: impl SqliteExecutor<'_>, id: i64) -> Result<Run, StoreError> {
    let mut query = QueryBuilder::new("");
    push_select(&mut query);
    query.push(" WHERE l.id = ").push_bind(id);
    let run = query.build_query_as().fetch_optional(executor).await?;
    run.ok_or(StoreError::NotFound)
}

pub(super) fn push_count(query: &mut QueryBuilder<Sqlite>, filter: &LogFilter) {
    query.push("SELECT COUNT(*) FROM query_logs l");
    filter.push(query, None);
}

/// `CROSS JOIN` keeps the log the outer table: its index gives the order, so
/// a page reads its own rows and not the whole period.
fn push_select(query: &mut QueryBuilder<Sqlite>) {
    query.push(
        "SELECT l.id, l.created_at, l.status, l.error_code, l.source, l.duration_ms, \
         l.row_count, u.id AS user_id, u.name AS user_name, u.email AS user_email, ",
    );
    query.push(CARD_COLUMNS);
    query.push(
        " FROM query_logs l CROSS JOIN projects p ON p.id = l.project_id \
         LEFT JOIN users u ON u.id = l.user_id LEFT JOIN widgets w ON w.id = l.widget_id",
    );
    query.push(CARD_JOINS);
}

pub(super) fn push_page(
    query: &mut QueryBuilder<Sqlite>,
    filter: &LogFilter,
    sort: Sort,
    after: Option<Cursor>,
    limit: u32,
) {
    push_select(query);
    filter.push(query, None);
    if let Some(cursor) = after {
        match sort {
            Sort::Time => {
                query.push(" AND (l.created_at, l.id) < (");
            }
            Sort::Duration => {
                query.push(" AND (l.duration_ms, l.created_at, l.id) < (");
                query.push_bind(cursor.duration_ms).push(", ");
            }
        }
        query.push_bind(cursor.created_at).push(", ");
        query.push_bind(cursor.id).push(")");
    }
    query.push(match sort {
        Sort::Time => " ORDER BY l.created_at DESC, l.id DESC",
        Sort::Duration => " ORDER BY l.duration_ms DESC, l.created_at DESC, l.id DESC",
    });
    query.push(" LIMIT ").push_bind(limit);
}
