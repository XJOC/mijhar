//! Connection options and the session every MySQL or MariaDB connection gets
//! before its first query: read-only, with a server-side statement timeout.

use std::str::FromStr;
use std::time::Duration;

use sqlx::mysql::{
    MySqlConnectOptions, MySqlConnection, MySqlDatabaseError, MySqlPool, MySqlPoolOptions,
};
use sqlx::{Executor, Row};

use crate::EngineError;

/// Each connection keeps its own statement cache, so the default of 100
/// multiplies by every open connection of every project.
const STATEMENT_CACHE: usize = 16;

/// MySQL error 3024 and MariaDB error 1969: the server stopped a statement
/// at `max_execution_time` or `max_statement_time`.
const TIMEOUT_ERRORS: [u16; 2] = [3024, 1969];

/// Parses the project's connection URL. The error carries nothing from the
/// URL, which holds the password.
pub(crate) fn connect_options(url: &str) -> Result<MySqlConnectOptions, EngineError> {
    let options =
        MySqlConnectOptions::from_str(url).map_err(|_| EngineError::SourceNotConfigured)?;
    Ok(tuned(options))
}

/// Options from the fields themselves, so the password is never part of a
/// string that could be parsed, printed or logged.
pub(crate) fn field_options(
    host: &str,
    port: u16,
    user: &str,
    password: &str,
) -> MySqlConnectOptions {
    tuned(
        MySqlConnectOptions::new()
            .host(host)
            .port(port)
            .username(user)
            .password(password),
    )
}

fn tuned(options: MySqlConnectOptions) -> MySqlConnectOptions {
    // sqlx adds PIPES_AS_CONCAT to sql_mode and forces time_zone to +00:00 by
    // default. Both change what a query means (`||`, NOW(), TIMESTAMP), so
    // queries would no longer match a plain MySQL client or Metabase.
    options
        .pipes_as_concat(false)
        .timezone(None)
        .statement_cache_capacity(STATEMENT_CACHE)
}

/// A pool that connects on first use. Every new connection runs `prepare`
/// before it is handed out.
pub(crate) fn pool(
    options: MySqlConnectOptions,
    max_connections: u32,
    timeout: Duration,
) -> MySqlPool {
    MySqlPoolOptions::new()
        .max_connections(max_connections.max(1))
        .min_connections(0)
        .after_connect(move |conn, _| Box::pin(prepare(conn, timeout)))
        .connect_lazy_with(options)
}

/// Makes the session read-only and sets the server's own statement timeout,
/// which stops the query on the server and not only the wait in Rust.
async fn prepare(conn: &mut MySqlConnection, timeout: Duration) -> Result<(), sqlx::Error> {
    let row = conn.fetch_one("SELECT VERSION()").await?;
    let version: &str = row.try_get(0)?;
    let kill = kill_statement(version.contains("MariaDB"), timeout);
    conn.execute("SET SESSION TRANSACTION READ ONLY").await?;
    conn.execute(sqlx::AssertSqlSafe(kill)).await?;
    Ok(())
}

/// MySQL takes milliseconds in `max_execution_time`; MariaDB takes seconds,
/// fractions allowed, in `max_statement_time`. Zero means "no limit" to both,
/// so the timeout is at least one millisecond.
fn kill_statement(mariadb: bool, timeout: Duration) -> String {
    let millis = timeout.as_millis().max(1);
    if mariadb {
        format!(
            "SET SESSION max_statement_time = {}.{:03}",
            millis / 1000,
            millis % 1000
        )
    } else {
        format!("SET SESSION max_execution_time = {millis}")
    }
}

/// True when the server stopped the statement at the session timeout.
pub(crate) fn is_timeout(error: &sqlx::Error) -> bool {
    // `code()` is the SQLSTATE, which both servers share with other errors;
    // the error number tells a timeout apart.
    error
        .as_database_error()
        .and_then(|db| db.try_downcast_ref::<MySqlDatabaseError>())
        .is_some_and(|db| TIMEOUT_ERRORS.contains(&db.number()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mysql_takes_milliseconds() {
        assert_eq!(
            kill_statement(false, Duration::from_millis(10_500)),
            "SET SESSION max_execution_time = 10500"
        );
    }

    #[test]
    fn mariadb_takes_seconds() {
        assert_eq!(
            kill_statement(true, Duration::from_millis(10_050)),
            "SET SESSION max_statement_time = 10.050"
        );
    }

    #[test]
    fn a_zero_timeout_still_limits_the_query() {
        assert_eq!(
            kill_statement(false, Duration::ZERO),
            "SET SESSION max_execution_time = 1"
        );
        assert_eq!(
            kill_statement(true, Duration::ZERO),
            "SET SESSION max_statement_time = 0.001"
        );
    }

    #[test]
    fn a_bad_url_error_does_not_show_the_url() {
        let error = connect_options("not a url with s3cret").unwrap_err();
        assert_eq!(error, EngineError::SourceNotConfigured);
        assert!(!error.to_string().contains("s3cret"));
    }

    #[cfg(feature = "live-db")]
    mod live {
        use sqlx::Connection;
        use sqlx::pool::PoolConnection;
        use sqlx::{MySql, Row};

        use super::*;

        async fn session(timeout: Duration) -> PoolConnection<MySql> {
            let url = std::env::var("MIJHAR_TEST_URL").expect("MIJHAR_TEST_URL");
            let pool = pool(connect_options(&url).unwrap(), 1, timeout);
            pool.acquire().await.unwrap()
        }

        async fn one_i64(conn: &mut MySqlConnection, sql: &'static str) -> i64 {
            conn.fetch_one(sql).await.unwrap().try_get(0).unwrap()
        }

        #[tokio::test]
        async fn writes_fail_on_the_server() {
            let mut conn = session(Duration::from_secs(5)).await;
            let error = conn
                .execute("INSERT INTO numbers (n) VALUES (5000)")
                .await
                .unwrap_err();
            assert!(error.as_database_error().is_some(), "{error}");
            assert_eq!(
                one_i64(&mut conn, "SELECT @@session.transaction_read_only").await,
                1
            );
        }

        #[tokio::test]
        async fn double_pipe_is_or() {
            let mut conn = session(Duration::from_secs(5)).await;
            assert_eq!(one_i64(&mut conn, "SELECT 0 || 1").await, 1);
        }

        #[tokio::test]
        async fn now_follows_the_server_time_zone() {
            // scripts/test-db.compose.yml runs both servers at +03:00.
            let mut conn = session(Duration::from_secs(5)).await;
            let sql = "SELECT TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), NOW())";
            assert_eq!(one_i64(&mut conn, sql).await, 180);
        }

        /// A connection whose session an administrator's default (or a
        /// `SET` from the connection options) left in `mode`, taken through
        /// the same `prepare` every pooled connection goes through.
        async fn prepared_session_with(mode: &str) -> Vec<String> {
            let url = std::env::var("MIJHAR_TEST_URL").expect("MIJHAR_TEST_URL");
            let mut conn = MySqlConnection::connect_with(&connect_options(&url).unwrap())
                .await
                .unwrap();
            conn.execute(sqlx::AssertSqlSafe(format!(
                "SET SESSION sql_mode = '{mode}'"
            )))
            .await
            .unwrap();
            prepare(&mut conn, Duration::from_secs(5)).await.unwrap();
            let row = conn.fetch_one("SELECT @@SESSION.sql_mode").await.unwrap();
            let modes: String = row.try_get(0).unwrap();
            println!("sql_mode after prepare, from `{mode}`: {modes}");
            modes.split(',').map(str::to_owned).collect()
        }

        async fn assert_string_modes_dropped(start: &str) {
            let modes = prepared_session_with(start).await;
            for banned in ["NO_BACKSLASH_ESCAPES", "ANSI_QUOTES", "ANSI"] {
                assert!(!modes.iter().any(|m| m == banned), "{start}: {modes:?}");
            }
            // Only those go; the administrator's other choices stay.
            assert!(
                modes.iter().any(|m| m == "STRICT_TRANS_TABLES"),
                "{start}: {modes:?}"
            );
        }

        #[tokio::test]
        async fn the_session_drops_no_backslash_escapes() {
            assert_string_modes_dropped("STRICT_TRANS_TABLES,NO_BACKSLASH_ESCAPES").await;
        }

        #[tokio::test]
        async fn the_session_drops_ansi_quotes() {
            assert_string_modes_dropped("STRICT_TRANS_TABLES,ANSI_QUOTES").await;
        }

        #[tokio::test]
        async fn the_session_drops_ansi_which_brings_ansi_quotes() {
            assert_string_modes_dropped("STRICT_TRANS_TABLES,ANSI").await;
        }

        #[tokio::test]
        async fn the_server_stops_a_long_query() {
            let mut conn = session(Duration::from_millis(500)).await;
            let started = std::time::Instant::now();
            let error = conn
                .fetch_one("SELECT SUM(a.n * b.n + c.n) FROM numbers a, numbers b, numbers c")
                .await
                .unwrap_err();
            assert!(is_timeout(&error), "{error}");
            assert!(started.elapsed() < Duration::from_secs(5));
            conn.detach().close().await.ok();
        }
    }
}
