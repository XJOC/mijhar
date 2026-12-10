//! Reads one query's rows from a project's SQLite file one at a time, each
//! cell written straight into the output. A connection goes back to the pool
//! only after a complete read; anything else may leave rows or a running
//! statement behind, so it is closed.
//!
//! There is no server to stop a query, so each read tells SQLite its deadline
//! first (`session::stop_at`), and SQLite stops the statement itself. Waiting
//! in Rust alone would leave the thread of the connection running it.

use std::time::Duration;

use futures_util::TryStreamExt;
use sqlx::pool::PoolConnection;
use sqlx::sqlite::{SqliteArguments, SqlitePool};
use sqlx::{Arguments, AssertSqlSafe, Column, Executor, Row, SqlSafeStr, Sqlite, Statement};
use tokio::time::{Instant, timeout, timeout_at};

use crate::EngineError;
use crate::executor::{Fetched, Sink};
use crate::limits::Limits;
use crate::sqlite::{session, types};
use crate::template::{BindValue, Rendered};

/// How long a close may take before the connection is simply dropped, so a
/// dead disk cannot hold the request.
const CLOSE_WAIT: Duration = Duration::from_secs(1);

/// `page_rows` is set for an explorer page, whose query asks for one row
/// more than the page holds.
pub(crate) async fn read(
    pool: &SqlitePool,
    rendered: &Rendered,
    limits: Limits,
    sink: Sink<'_>,
    page_rows: Option<u64>,
    deadline: Instant,
) -> Result<Fetched, EngineError> {
    let mut conn = acquire(pool, deadline).await?;
    let reading = read_rows(&mut conn, rendered, limits, sink, page_rows, deadline);
    let result = timeout_at(deadline, reading)
        .await
        .unwrap_or(Err(EngineError::QueryTimeout));
    release(
        conn,
        matches!(&result, Ok(fetched) if !fetched.output.truncated),
    )
    .await;
    result
}

/// A connection from the project's pool, waiting no later than `deadline`.
/// The file is checked first, every time: it may have been replaced since the
/// pool was opened.
pub(crate) async fn acquire(
    pool: &SqlitePool,
    deadline: Instant,
) -> Result<PoolConnection<Sqlite>, EngineError> {
    session::check_file(pool.connect_options().get_filename())?;
    match timeout_at(deadline, pool.acquire()).await {
        Ok(Ok(conn)) => Ok(conn),
        // The file is locked by another program and the lock did not end
        // within the busy timeout, which a new connection waits out too.
        Ok(Err(error)) if session::is_timeout(&error) => Err(EngineError::QueryTimeout),
        Ok(Err(error)) => Err(unavailable(&error)),
        Err(_) => Err(EngineError::SourceUnavailable),
    }
}

/// Returns the connection to the pool after a complete read, with no
/// deadline left on it, and closes any other: a read that stopped early may
/// leave rows or a running statement behind.
pub(crate) async fn release(mut conn: PoolConnection<Sqlite>, complete: bool) {
    if complete && session::stop_never(&mut conn).await.is_ok() {
        return;
    }
    // Not awaited past CLOSE_WAIT; dropping the future drops the connection.
    let _ = timeout(CLOSE_WAIT, conn.close()).await;
}

async fn read_rows(
    conn: &mut PoolConnection<Sqlite>,
    rendered: &Rendered,
    limits: Limits,
    sink: Sink<'_>,
    page_rows: Option<u64>,
    deadline: Instant,
) -> Result<Fetched, EngineError> {
    session::stop_at(conn, deadline)
        .await
        .map_err(|e| query_error(&e))?;
    // Preparing first gives the column names even when no row comes back.
    // The statement stays in the connection's cache, so running it does not
    // prepare it again.
    let sql = AssertSqlSafe(rendered.sql.as_str()).into_sql_str();
    let statement = conn.prepare(sql).await.map_err(|e| query_error(&e))?;
    let names = statement.columns().iter().map(|column| column.name());
    // The declared type is read once for the query, not once for each cell.
    let declared: Vec<types::Declared> = statement
        .columns()
        .iter()
        .map(|column| types::declared(column.type_info()))
        .collect();
    let format = sink.format();
    let mut writer = sink.writer(limits, names)?;
    let mut rows = statement
        .query_with(arguments(&rendered.binds)?)
        .fetch(&mut **conn);
    let mut written = 0;
    let mut has_next = false;
    while let Some(row) = rows.try_next().await.map_err(|e| query_error(&e))? {
        // The row past a full page is read, so the connection ends clean and
        // goes back to the pool, but not written.
        if page_rows == Some(written) {
            has_next = true;
            continue;
        }
        written += 1;
        if !writer.begin_row() {
            break;
        }
        for (i, declared) in declared.iter().enumerate() {
            let value = row
                .try_get_raw(i)
                .map_err(|_| EngineError::ColumnUnreadable)?;
            types::with_cell(value, *declared, format, |cell| writer.cell(cell))?;
        }
        if !writer.end_row() {
            break;
        }
    }
    Ok(Fetched {
        output: writer.finish(),
        has_next,
    })
}

/// SQLite takes a bound text, number or real, and a date as the text it is
/// stored as.
fn arguments(binds: &[BindValue]) -> Result<SqliteArguments, EngineError> {
    let mut args = SqliteArguments::default();
    for bind in binds {
        let added = match bind {
            BindValue::Text(v) | BindValue::Date(v) => args.add(v.as_str()),
            BindValue::Int(v) => args.add(*v),
            BindValue::Float(v) => args.add(*v),
        };
        added.map_err(|_| EngineError::QueryFailed)?;
    }
    Ok(args)
}

/// SQLite's message often quotes the SQL, so only its result code is logged.
pub(crate) fn query_error(error: &sqlx::Error) -> EngineError {
    if session::is_timeout(error) {
        return EngineError::QueryTimeout;
    }
    match session::result_code(error) {
        Some(code) => {
            tracing::info!(result_code = code, "database refused the query");
            EngineError::QueryFailed
        }
        None => unavailable(error),
    }
}

/// Connection failures. The `sqlx` message may hold the path of the file, so
/// only its kind is logged.
fn unavailable(error: &sqlx::Error) -> EngineError {
    let kind = match error {
        sqlx::Error::Io(_) => "io",
        sqlx::Error::PoolTimedOut => "pool_timed_out",
        sqlx::Error::PoolClosed => "pool_closed",
        sqlx::Error::WorkerCrashed => "worker_crashed",
        sqlx::Error::Database(_) => "refused",
        _ => "other",
    };
    tracing::warn!(kind, "project database is unavailable");
    EngineError::SourceUnavailable
}
