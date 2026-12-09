//! Connection options and the session every PostgreSQL connection gets before
//! its first query: read-only, with a server-side statement timeout and a
//! search path of the project's schema alone.

use std::str::FromStr;
use std::sync::Arc;
use std::time::Duration;

use sqlx::postgres::{PgConnectOptions, PgConnection, PgDatabaseError, PgPool, PgPoolOptions};

use crate::EngineError;

/// Each connection keeps its own statement cache, so the default of 100
/// multiplies by every open connection of every project.
const STATEMENT_CACHE: usize = 16;

/// SQLSTATE `query_canceled`: the server stopped a statement at
/// `statement_timeout`.
const QUERY_CANCELED: &str = "57014";

/// Parses the project's connection URL. The error carries nothing from the
/// URL, which holds the password.
pub(crate) fn connect_options(url: &str) -> Result<PgConnectOptions, EngineError> {
    let options = PgConnectOptions::from_str(url).map_err(|_| EngineError::SourceNotConfigured)?;
    Ok(options.statement_cache_capacity(STATEMENT_CACHE))
}

/// A pool that connects on first use. Every new connection runs `prepare`
/// before it is handed out. `schema` is the project's `db_name`.
pub(crate) fn pool(
    options: PgConnectOptions,
    max_connections: u32,
    timeout: Duration,
    schema: &str,
) -> PgPool {
    let schema: Arc<str> = Arc::from(schema);
    PgPoolOptions::new()
        .max_connections(max_connections.max(1))
        .min_connections(0)
        .after_connect(move |conn, _| {
            let schema = Arc::clone(&schema);
            Box::pin(async move { prepare(conn, timeout, &schema).await })
        })
        .connect_lazy_with(options)
}

/// Makes the session read-only, sets the server's own statement timeout,
/// which stops the query on the server and not only the wait in Rust, and
/// narrows `search_path` to the project's schema. The values are bound, so a
/// schema name cannot add a statement.
async fn prepare(
    conn: &mut PgConnection,
    timeout: Duration,
    schema: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "SELECT set_config('default_transaction_read_only', 'on', false), \
                set_config('statement_timeout', $1, false), \
                set_config('search_path', $2, false)",
    )
    .bind(timeout_setting(timeout))
    .bind(search_path(schema))
    .execute(conn)
    .await?;
    Ok(())
}

/// Milliseconds as text. Zero means "no limit" to the server, so the timeout
/// is at least one millisecond.
fn timeout_setting(timeout: Duration) -> String {
    timeout.as_millis().max(1).to_string()
}

/// `search_path` is a list of names, so the schema is written as one quoted
/// name, with its own quotes doubled.
fn search_path(schema: &str) -> String {
    format!("\"{}\"", schema.replace('"', "\"\""))
}

/// True when the server stopped the statement at the session timeout.
pub(crate) fn is_timeout(error: &sqlx::Error) -> bool {
    error
        .as_database_error()
        .and_then(|db| db.try_downcast_ref::<PgDatabaseError>())
        .is_some_and(|db| db.code() == QUERY_CANCELED)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_timeout_is_in_milliseconds_and_never_zero() {
        assert_eq!(timeout_setting(Duration::from_millis(10_500)), "10500");
        assert_eq!(timeout_setting(Duration::ZERO), "1");
    }

    #[test]
    fn the_schema_is_one_quoted_name() {
        assert_eq!(search_path("sales"), "\"sales\"");
        assert_eq!(search_path("a\",public"), "\"a\"\",public\"");
    }

    #[test]
    fn a_bad_url_error_does_not_show_the_url() {
        let error = connect_options("not a url with s3cret").unwrap_err();
        assert_eq!(error, EngineError::SourceNotConfigured);
        assert!(!error.to_string().contains("s3cret"));
    }
}
