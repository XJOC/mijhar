//! Reads one query's rows from MySQL or MariaDB one at a time, each cell
//! written straight into the output. A connection goes back to the pool after a
//! complete read, or when its request leaves while the query still runs
//! (`Answering`). Anything else may leave rows or a running statement behind, so
//! it is closed, and so is one whose query may have set a user variable.

use std::time::Duration;

use futures_util::TryStreamExt;
use sqlx::mysql::{MySqlArguments, MySqlPool, MySqlStatement};
use sqlx::pool::PoolConnection;
use sqlx::{Arguments, AssertSqlSafe, Column, Executor, MySql, Row, SqlSafeStr, SqlStr, Statement};
use tokio::time::{Instant, timeout, timeout_at};

use crate::EngineError;
use crate::executor::{Fetched, Sink};
use crate::lending::waiting;
use crate::limits::Limits;
use crate::mysql::projection::{Projection, descriptor};
use crate::mysql::{session, types};
use crate::template::{BindValue, Rendered};

mod projected;
pub(crate) use projected::read_projected;

/// How long a close may take before the socket is simply dropped, so a dead
/// network cannot hold the request.
const CLOSE_WAIT: Duration = Duration::from_secs(1);

/// `page_rows` is set for an explorer page, whose query asks for one row
/// more than the page holds.
pub(crate) async fn read(
    pool: &MySqlPool,
    rendered: &Rendered,
    limits: Limits,
    sink: Sink<'_>,
    page_rows: Option<u64>,
    deadline: Instant,
) -> Result<Fetched, EngineError> {
    let mut conn = acquire(pool, deadline).await?;
    // A user variable outlives its query on the connection, where the next
    // one, perhaps another person's, would read it. Closed on drop, so a
    // request abandoned in the middle of the read leaves none either.
    if rendered.sql.contains('@') {
        conn.close_on_drop();
    }
    let reading = read_rows(&mut conn, rendered, limits, sink, page_rows, None);
    let result = timeout_at(deadline, reading)
        .await
        .unwrap_or(Err(EngineError::QueryTimeout));
    if !matches!(&result, Ok(fetched) if !fetched.output.truncated) {
        discard(conn).await;
    }
    result
}

/// A connection from the project's pool, waiting no later than `deadline`.
pub(crate) async fn acquire(
    pool: &MySqlPool,
    deadline: Instant,
) -> Result<PoolConnection<MySql>, EngineError> {
    match timeout_at(deadline, waiting(pool.acquire())).await {
        Ok(Ok(conn)) => Ok(conn),
        Ok(Err(error)) => Err(unavailable(&error)),
        Err(_) => Err(EngineError::SourceUnavailable),
    }
}

/// Closes a connection that may still hold rows or a running statement, so
/// it never goes back to the pool.
pub(crate) async fn discard(conn: PoolConnection<MySql>) {
    // Not awaited past CLOSE_WAIT; dropping the future drops the socket.
    let _ = timeout(CLOSE_WAIT, conn.close()).await;
}

async fn read_rows(
    conn: &mut PoolConnection<MySql>,
    rendered: &Rendered,
    limits: Limits,
    sink: Sink<'_>,
    page_rows: Option<u64>,
    plan: Option<&Projection>,
) -> Result<Fetched, EngineError> {
    // Preparing first gives the column names even when no row comes back.
    let sql = AssertSqlSafe(rendered.sql.as_str()).into_sql_str();
    let (mut answering, statement) = Answering::prepare(conn, sql).await?;
    if let Some(plan) = plan {
        descriptor::check_description(plan, statement.columns())?;
    }
    let names = statement.columns().iter().map(|column| column.name());
    let format = sink.format();
    let mut writer = sink.writer(limits, names)?;
    let mut rows = statement
        .query_with(arguments(&rendered.binds)?)
        .fetch(&mut **answering.conn);
    let mut written = 0;
    let mut has_next = false;
    while let Some(row) = rows.try_next().await.map_err(|e| query_error(&e))? {
        answering.close_if_left = true;
        if plan.is_some() {
            descriptor::check_row(statement.columns(), row.columns())?;
        }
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
        for i in 0..row.len() {
            let value = row
                .try_get_raw(i)
                .map_err(|_| EngineError::ColumnUnreadable)?;
            types::with_cell(value, format, |cell| writer.cell(cell))?;
        }
        if !writer.end_row() {
            break;
        }
    }
    answering.close_if_left = false;
    Ok(Fetched {
        output: writer.finish(),
        has_next,
    })
}

/// A connection that is being read from. The request can leave at any wait, and
/// its connection then goes back to the pool, which waits for the rest of the
/// answer. While the query still runs that is right: queries nobody waits for do
/// not pile up in the database beside new ones. While a statement is being
/// prepared, or rows arrive, the connection is closed instead. The library does
/// not know of the first and cannot go on from the middle of a row: it would wait
/// for good, or take what is left for the answer to the next query. The start of
/// the first row cannot be seen from here. Left in the middle of that one, the
/// connection is closed when the pool has waited as long as a query may take.
pub(crate) struct Answering<'a> {
    pub(crate) conn: &'a mut PoolConnection<MySql>,
    pub(crate) close_if_left: bool,
}

impl<'a> Answering<'a> {
    /// The statement stays in the connection's cache, so running it does not
    /// prepare it again.
    pub(crate) async fn prepare(
        conn: &'a mut PoolConnection<MySql>,
        sql: SqlStr,
    ) -> Result<(Self, MySqlStatement), EngineError> {
        let mut answering = Self {
            conn,
            close_if_left: true,
        };
        let prepared = answering.conn.prepare(sql).await;
        let statement = prepared.map_err(|e| query_error(&e))?;
        answering.close_if_left = false;
        Ok((answering, statement))
    }
}

impl Drop for Answering<'_> {
    fn drop(&mut self) {
        if self.close_if_left {
            self.conn.close_on_drop();
        }
    }
}

fn arguments(binds: &[BindValue]) -> Result<MySqlArguments, EngineError> {
    let mut args = MySqlArguments::default();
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

/// The server's message often quotes the SQL, so only its error number is
/// logged.
pub(crate) fn query_error(error: &sqlx::Error) -> EngineError {
    if session::is_timeout(error) {
        return EngineError::QueryTimeout;
    }
    match error
        .as_database_error()
        .and_then(|db| db.try_downcast_ref::<sqlx::mysql::MySqlDatabaseError>())
    {
        Some(db) => {
            tracing::info!(error_number = db.number(), "database refused the query");
            EngineError::QueryFailed
        }
        None => unavailable(error),
    }
}

/// Connection failures. The `sqlx` message may hold the host or user, so only
/// its kind is logged.
fn unavailable(error: &sqlx::Error) -> EngineError {
    let kind = match error {
        sqlx::Error::Io(_) => "io",
        sqlx::Error::Tls(_) => "tls",
        sqlx::Error::Protocol(_) => "protocol",
        sqlx::Error::PoolTimedOut => "pool_timed_out",
        sqlx::Error::PoolClosed => "pool_closed",
        sqlx::Error::Database(_) => "refused",
        _ => "other",
    };
    tracing::warn!(kind, "project database is unavailable");
    EngineError::SourceUnavailable
}
