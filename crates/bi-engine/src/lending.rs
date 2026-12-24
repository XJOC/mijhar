//! When the pool of a MySQL or PostgreSQL project takes a connection back.

use std::time::Duration;

use sqlx::Connection;
use tokio::time::timeout;

/// Whether a connection on its way back to the pool is done with its last
/// answer. The query of a request that left runs on, and its connection is lent
/// again only after the answer. `limit` is how long a query may take: a database
/// that went silent would otherwise keep the connection for good.
pub(crate) async fn answer_ended(
    conn: &mut impl Connection,
    limit: Duration,
) -> Result<bool, sqlx::Error> {
    // `flush` reads to the end of the answer and asks the server nothing.
    Ok(matches!(timeout(limit, conn.flush()).await, Ok(Ok(()))))
}
