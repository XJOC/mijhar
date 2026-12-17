use sqlx::pool::PoolConnection;
use sqlx::{Connection, MySql};

use super::{query_error, read_rows};
use crate::EngineError;
use crate::executor::{Fetched, Sink};
use crate::limits::Limits;
use crate::mysql::projection::Projection;
use crate::template::Rendered;

pub(crate) async fn read_projected(
    conn: &mut PoolConnection<MySql>,
    rendered: &Rendered,
    plan: &Projection,
    limits: Limits,
    sink: Sink<'_>,
    page_rows: Option<u64>,
) -> Result<Fetched, EngineError> {
    // A later row may invalidate the entire result. Never write through
    // to an external sheet before the stream has been checked.
    if !matches!(sink, Sink::Buffer(_)) {
        return Err(EngineError::ExplorerUnknownTable);
    }
    // A cached statement may predate the metadata lock, even for empty pages.
    conn.clear_cached_statements()
        .await
        .map_err(|e| query_error(&e))?;
    read_rows(conn, rendered, limits, sink, page_rows, Some(plan)).await
}
