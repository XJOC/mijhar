//! Reads one query's rows from PostgreSQL one at a time, each cell written
//! straight into the output. A connection goes back to the pool only after a
//! complete read; anything else may leave rows or a running statement behind,
//! so it is closed.

use std::time::Duration;

use futures_util::TryStreamExt;
use sqlx::pool::PoolConnection;
use sqlx::postgres::{PgArguments, PgDatabaseError, PgPool, PgTypeInfo};
use sqlx::types::chrono::NaiveDate;
use sqlx::{
    Arguments, AssertSqlSafe, Column, Executor, Postgres, Row, SqlSafeStr, Statement, Type,
};
use tokio::time::{Instant, timeout, timeout_at};

use crate::EngineError;
use crate::executor::{Fetched, Sink};
use crate::lending::waiting;
use crate::limits::Limits;
use crate::postgres::{session, types};
use crate::template::{BindValue, Rendered};

/// How long a close may take before the socket is simply dropped, so a dead
/// network cannot hold the request.
const CLOSE_WAIT: Duration = Duration::from_secs(1);

/// `page_rows` is set for an explorer page, whose query asks for one row
/// more than the page holds.
pub(crate) async fn read(
    pool: &PgPool,
    rendered: &Rendered,
    limits: Limits,
    sink: Sink<'_>,
    page_rows: Option<u64>,
    deadline: Instant,
) -> Result<Fetched, EngineError> {
    let mut conn = acquire(pool, deadline).await?;
    let reading = read_rows(&mut conn, rendered, limits, sink, page_rows);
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
    pool: &PgPool,
    deadline: Instant,
) -> Result<PoolConnection<Postgres>, EngineError> {
    match timeout_at(deadline, waiting(pool.acquire())).await {
        Ok(Ok(conn)) => Ok(conn),
        Ok(Err(error)) => Err(unavailable(&error)),
        Err(_) => Err(EngineError::SourceUnavailable),
    }
}

/// Closes a connection that may still hold rows or a running statement, so
/// it never goes back to the pool.
pub(crate) async fn discard(conn: PoolConnection<Postgres>) {
    // Not awaited past CLOSE_WAIT; dropping the future drops the socket.
    let _ = timeout(CLOSE_WAIT, conn.close()).await;
}

async fn read_rows(
    conn: &mut PoolConnection<Postgres>,
    rendered: &Rendered,
    limits: Limits,
    sink: Sink<'_>,
    page_rows: Option<u64>,
) -> Result<Fetched, EngineError> {
    // Preparing first gives the column names even when no row comes back.
    // The parameter types are declared, so the server does not guess them
    // from the SQL and the binary values below always fit.
    let sql = AssertSqlSafe(rendered.sql.as_str()).into_sql_str();
    let types: Vec<PgTypeInfo> = rendered.binds.iter().map(declared_type).collect();
    let statement = conn
        .prepare_with(sql, &types)
        .await
        .map_err(|e| query_error(&e))?;
    let names = statement.columns().iter().map(|column| column.name());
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
    Ok(Fetched {
        output: writer.finish(),
        has_next,
    })
}

/// The types `sqlx` knows by number. One given by its name is looked up on the
/// server first, by every new connection.
fn declared_type(bind: &BindValue) -> PgTypeInfo {
    match bind {
        BindValue::Text(_) => <str as Type<Postgres>>::type_info(),
        BindValue::Int(_) => <i64 as Type<Postgres>>::type_info(),
        BindValue::Float(_) => <f64 as Type<Postgres>>::type_info(),
        BindValue::Date(_) => <NaiveDate as Type<Postgres>>::type_info(),
    }
}

fn arguments(binds: &[BindValue]) -> Result<PgArguments, EngineError> {
    let mut args = PgArguments::default();
    for bind in binds {
        let added = match bind {
            BindValue::Text(v) => args.add(v.as_str()),
            BindValue::Int(v) => args.add(*v),
            BindValue::Float(v) => args.add(*v),
            // The template already checked the text is a real calendar day.
            BindValue::Date(v) => args.add(
                NaiveDate::parse_from_str(v, "%Y-%m-%d").map_err(|_| EngineError::QueryFailed)?,
            ),
        };
        added.map_err(|_| EngineError::QueryFailed)?;
    }
    Ok(args)
}

/// The server's message often quotes the SQL, so only its SQLSTATE is logged.
pub(crate) fn query_error(error: &sqlx::Error) -> EngineError {
    if session::is_timeout(error) {
        return EngineError::QueryTimeout;
    }
    match error
        .as_database_error()
        .and_then(|db| db.try_downcast_ref::<PgDatabaseError>())
    {
        Some(db) => {
            tracing::info!(sqlstate = db.code(), "database refused the query");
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
