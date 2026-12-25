//! When the pool of a MySQL or PostgreSQL project lends a connection, and when
//! it takes one back.

use std::time::Duration;

use sqlx::Connection;
use tokio::time::{Instant, timeout};

tokio::task_local! {
    /// When the request began to wait for a connection.
    static WAITING_SINCE: Instant;
}

/// Runs a pool's `acquire`, and lets `still_connected` know when it began.
pub(crate) async fn waiting<T>(acquire: impl Future<Output = T>) -> T {
    WAITING_SINCE.scope(Instant::now(), acquire).await
}

/// Whether an idle connection still has its server, which may have hung up on
/// it since its last query. One that came back while the request was waiting
/// has just answered on its way, so it is not asked again: the cards of a
/// dashboard wait for one another's connections, and the question would add a
/// trip to the database to each card. The pool's own cleaner also puts
/// connections back, and does not ask them, but it runs every ten minutes and
/// holds one for microseconds.
pub(crate) async fn still_connected(
    conn: &mut impl Connection,
    idle_for: Duration,
) -> Result<bool, sqlx::Error> {
    let just_came_back = WAITING_SINCE
        .try_with(|since| idle_for < since.elapsed())
        .unwrap_or(false);
    Ok(just_came_back || conn.ping().await.is_ok())
}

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
