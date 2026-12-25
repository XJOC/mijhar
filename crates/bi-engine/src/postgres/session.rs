//! Connection options and the session every PostgreSQL connection gets before
//! its first query: read-only, with a server-side statement timeout and a
//! search path of the project's schema alone.

use std::str::FromStr;
use std::sync::Arc;
use std::time::Duration;

use sqlx::ConnectOptions;
use sqlx::postgres::{PgConnectOptions, PgConnection, PgDatabaseError, PgPool, PgPoolOptions};

use crate::EngineError;
use crate::lending::{answer_ended, still_connected};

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
    // The SQL here is the administrator's query text. sqlx would write it to
    // the log at DEBUG, and at WARN when a statement runs over a second; the
    // server logs the result of each run without the SQL.
    Ok(options
        .statement_cache_capacity(STATEMENT_CACHE)
        .disable_statement_logging())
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
        .test_before_acquire(false)
        .before_acquire(|conn, meta| Box::pin(still_connected(conn, meta.idle_for)))
        .after_release(move |conn, _| Box::pin(answer_ended(conn, timeout)))
        .connect_lazy_with(options)
}

/// Makes the session read-only, sets the server's own statement timeout,
/// which stops the query on the server and not only the wait in Rust, and
/// narrows `search_path` to the project's schema. It also turns
/// `standard_conforming_strings` on, which the guard assumes: with it off a
/// backslash would escape inside a plain string. The values are bound, so a
/// schema name cannot add a statement.
async fn prepare(
    conn: &mut PgConnection,
    timeout: Duration,
    schema: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "SELECT set_config('default_transaction_read_only', 'on', false), \
                set_config('statement_timeout', $1, false), \
                set_config('search_path', $2, false), \
                set_config('standard_conforming_strings', 'on', false)",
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

    #[cfg(feature = "live-postgres")]
    mod live {
        use sqlx::pool::PoolConnection;
        use sqlx::{Connection, Executor, Postgres, Row};

        use super::*;

        fn url() -> String {
            std::env::var("MIJHAR_TEST_URL").expect("MIJHAR_TEST_URL")
        }

        async fn session_as(url: &str, timeout: Duration) -> PoolConnection<Postgres> {
            let pool = pool(connect_options(url).unwrap(), 1, timeout, "shop");
            pool.acquire().await.unwrap()
        }

        async fn one_string(conn: &mut PoolConnection<Postgres>, sql: &'static str) -> String {
            conn.fetch_one(sql).await.unwrap().try_get(0).unwrap()
        }

        /// The server may hang up on a connection that waits in the pool. The
        /// next query then gets another one.
        #[tokio::test]
        async fn a_connection_the_server_closed_is_replaced() {
            let options = connect_options(&url()).unwrap();
            let pool = pool(options.clone(), 1, Duration::from_secs(5), "shop");
            let number = async || -> i32 {
                let mut conn = pool.acquire().await.unwrap();
                let row = conn.fetch_one("SELECT pg_backend_pid()").await.unwrap();
                row.try_get(0).unwrap()
            };
            let closed = number().await;
            while pool.num_idle() == 0 {
                tokio::time::sleep(Duration::from_millis(5)).await;
            }
            let mut other = PgConnection::connect_with(&options).await.unwrap();
            let done: bool = sqlx::query_scalar("SELECT pg_terminate_backend($1)")
                .bind(closed)
                .fetch_one(&mut other)
                .await
                .unwrap();
            assert!(done);
            assert_ne!(number().await, closed);
        }

        /// The visitor left, and the answer to their query does not come.
        #[tokio::test]
        async fn a_connection_whose_answer_does_not_end_is_replaced() {
            let options = connect_options(&url()).unwrap();
            let pool = pool(options, 1, Duration::from_secs(1), "shop");
            let mut conn = pool.acquire().await.unwrap();
            // Without the limit of the server itself, which ends it in time.
            conn.execute("SET statement_timeout = 0").await.unwrap();
            let asked = conn.fetch_one("SELECT pg_sleep(20)");
            let left = tokio::time::timeout(Duration::from_millis(200), asked).await;
            assert!(left.is_err());
            drop(conn);
            let next = tokio::time::timeout(Duration::from_secs(5), pool.acquire()).await;
            assert!(next.is_ok_and(|conn| conn.is_ok()));
        }

        /// The writer role may INSERT, so only the session's own read-only
        /// setting can stop it.
        #[tokio::test]
        async fn writes_fail_on_the_server_even_for_a_role_that_may_write() {
            let writer = url().replace("reader:reader", "writer:writer");
            let mut conn = session_as(&writer, Duration::from_secs(5)).await;
            let error = conn
                .execute("INSERT INTO shop.numbers (n) VALUES (5000)")
                .await
                .unwrap_err();
            let code = error.as_database_error().and_then(|db| db.code());
            // read_only_sql_transaction
            assert_eq!(code.as_deref(), Some("25006"), "{error}");
            assert_eq!(
                one_string(&mut conn, "SHOW default_transaction_read_only").await,
                "on"
            );
        }

        /// A connection whose session an administrator's default left with
        /// backslash-escaping strings, taken through `prepare`.
        #[tokio::test]
        async fn the_session_forces_standard_conforming_strings() {
            let mut conn = PgConnection::connect_with(&connect_options(&url()).unwrap())
                .await
                .unwrap();
            conn.execute("SET standard_conforming_strings = off")
                .await
                .unwrap();
            prepare(&mut conn, Duration::from_secs(5), "shop")
                .await
                .unwrap();
            let on: String = conn
                .fetch_one("SHOW standard_conforming_strings")
                .await
                .unwrap()
                .try_get(0)
                .unwrap();
            println!("standard_conforming_strings after prepare: {on}");
            assert_eq!(on, "on");
            // With the setting on a backslash is an ordinary character; off, `\b` is a backspace.
            let text: String = conn
                .fetch_one(r"SELECT 'a\b'")
                .await
                .unwrap()
                .try_get(0)
                .unwrap();
            assert_eq!(text, r"a\b");
        }

        #[tokio::test]
        async fn the_search_path_is_the_project_schema_alone() {
            let mut conn = session_as(&url(), Duration::from_secs(5)).await;
            assert_eq!(one_string(&mut conn, "SHOW search_path").await, "\"shop\"");
            // An unqualified name resolves in the schema, with no prefix.
            let n: i64 = conn
                .fetch_one("SELECT count(*) FROM numbers")
                .await
                .unwrap()
                .try_get(0)
                .unwrap();
            assert_eq!(n, 1000);
        }

        /// sqlx logs a statement slower than a second at WARN with its whole
        /// SQL, which for a project is the administrator's query text.
        #[tokio::test]
        async fn a_slow_statement_leaves_no_sql_in_the_log() {
            use crate::log_probe::{MARKER, capture};

            let sql = "SELECT /* MIJHAR_LOG_MARKER */ pg_sleep(1.2)";

            // The control: options as sqlx makes them log the marker, so the
            // capture is known to see this line when it is there.
            let (log, guard) = capture();
            let plain = PgConnectOptions::from_str(&url()).unwrap();
            let mut conn = PgConnection::connect_with(&plain).await.unwrap();
            conn.fetch_one(sql).await.unwrap();
            drop(guard);
            assert!(log.text().contains(MARKER), "{}", log.text());

            let (log, _guard) = capture();
            let mut conn = session_as(&url(), Duration::from_secs(5)).await;
            let started = std::time::Instant::now();
            conn.fetch_one(sql).await.unwrap();
            assert!(started.elapsed() >= Duration::from_secs(1));
            println!("log of the slow statement: {:?}", log.text());
            assert!(!log.text().contains(MARKER), "{}", log.text());
        }

        #[tokio::test]
        async fn a_run_still_logs_its_result_line_without_the_sql() {
            use crate::executor::Status;
            use crate::log_probe::{MARKER, run_logged};
            use crate::source::SourceKind;

            let (execution, log) = run_logged(SourceKind::Postgres, "shop").await;
            assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
            assert!(log.contains("query finished"), "{log}");
            assert!(log.contains("project_id=7"), "{log}");
            assert!(!log.contains(MARKER), "{log}");
        }

        #[tokio::test]
        async fn the_server_stops_a_long_query() {
            let mut conn = session_as(&url(), Duration::from_millis(500)).await;
            let started = std::time::Instant::now();
            let error = conn
                .fetch_one("SELECT sum(a.n * b.n + c.n) FROM numbers a, numbers b, numbers c")
                .await
                .unwrap_err();
            assert!(is_timeout(&error), "{error}");
            assert!(started.elapsed() < Duration::from_secs(5));
            conn.detach().close().await.ok();
        }
    }
}
