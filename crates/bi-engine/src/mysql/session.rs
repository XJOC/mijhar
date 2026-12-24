//! Connection options and the session every MySQL or MariaDB connection gets
//! before its first query: read-only, with a server-side statement timeout.

use std::str::FromStr;
use std::time::Duration;

use sqlx::mysql::{
    MySqlConnectOptions, MySqlConnection, MySqlDatabaseError, MySqlPool, MySqlPoolOptions,
};
use sqlx::{ConnectOptions, Executor, Row};

use crate::EngineError;
use crate::lending::{answer_ended, still_connected};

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
        // The SQL here is the administrator's query text. sqlx would write it
        // to the log at DEBUG, and at WARN when a statement runs over a
        // second; the server logs the result of each run without the SQL.
        .disable_statement_logging()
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
        .test_before_acquire(false)
        .before_acquire(|conn, meta| Box::pin(still_connected(conn, meta.idle_for)))
        .after_release(move |conn, _| Box::pin(answer_ended(conn, timeout)))
        .connect_lazy_with(options)
}

/// Makes the session read-only, sets the server's own statement timeout,
/// which stops the query on the server and not only the wait in Rust, and
/// takes the string-changing modes out of `sql_mode`. The mode and the timeout
/// share one `SET`, after the query that reads the version and the current
/// mode, so a new connection costs three round trips.
async fn prepare(conn: &mut MySqlConnection, timeout: Duration) -> Result<(), sqlx::Error> {
    let row = conn
        .fetch_one("SELECT VERSION(), @@SESSION.sql_mode")
        .await?;
    let version: &str = row.try_get(0)?;
    let mode: &str = row.try_get(1)?;
    let set = mode_and_timeout(version.contains("MariaDB"), timeout, mode)?;
    // Its own statement: MariaDB before 11.1 has no `transaction_read_only`
    // variable to put in the list below, and this form works everywhere.
    conn.execute("SET SESSION TRANSACTION READ ONLY").await?;
    conn.execute(sqlx::AssertSqlSafe(set)).await?;
    Ok(())
}

/// The `sql_mode` entries that change where a string literal ends or what
/// `"` means. The guard and the template parser assume neither is on, so the
/// session never runs with them, whatever the administrator set. The other
/// entries are combination modes that include `ANSI_QUOTES`: `ANSI` in MySQL
/// and MariaDB, and `ORACLE`, `MSSQL`, `POSTGRESQL`, `DB2` and `MAXDB` in
/// MariaDB. Left in the list, the server expands them and switches
/// `ANSI_QUOTES` back on, so they go too.
const STRING_MODES: [&str; 8] = [
    "NO_BACKSLASH_ESCAPES",
    "ANSI_QUOTES",
    "ANSI",
    "ORACLE",
    "MSSQL",
    "POSTGRESQL",
    "DB2",
    "MAXDB",
];

/// `sql_mode` without `STRING_MODES`, in the order the server reported it.
/// Fails on an entry that is not a plain mode name, because the result goes
/// into a quoted literal.
fn without_string_modes(mode: &str) -> Result<String, sqlx::Error> {
    let mut kept = Vec::new();
    for entry in mode.split(',').filter(|entry| !entry.is_empty()) {
        if !entry
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_')
        {
            return Err(sqlx::Error::Protocol("unexpected sql_mode entry".into()));
        }
        if !STRING_MODES.contains(&entry) {
            kept.push(entry);
        }
    }
    Ok(kept.join(","))
}

/// The `SET` that applies the mode without `STRING_MODES` and the timeout.
fn mode_and_timeout(
    mariadb: bool,
    timeout: Duration,
    sql_mode: &str,
) -> Result<String, sqlx::Error> {
    let modes = without_string_modes(sql_mode)?;
    let kill = kill_statement(mariadb, timeout);
    Ok(format!("SET SESSION sql_mode = '{modes}', {kill}"))
}

/// The timeout assignment. MySQL takes milliseconds in `max_execution_time`;
/// MariaDB takes seconds, fractions allowed, in `max_statement_time`. Zero
/// means "no limit" to both, so the timeout is at least one millisecond.
fn kill_statement(mariadb: bool, timeout: Duration) -> String {
    let millis = timeout.as_millis().max(1);
    if mariadb {
        format!(
            "max_statement_time = {}.{:03}",
            millis / 1000,
            millis % 1000
        )
    } else {
        format!("max_execution_time = {millis}")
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
            "max_execution_time = 10500"
        );
    }

    #[test]
    fn mariadb_takes_seconds() {
        assert_eq!(
            kill_statement(true, Duration::from_millis(10_050)),
            "max_statement_time = 10.050"
        );
    }

    #[test]
    fn a_zero_timeout_still_limits_the_query() {
        assert_eq!(
            kill_statement(false, Duration::ZERO),
            "max_execution_time = 1"
        );
        assert_eq!(
            kill_statement(true, Duration::ZERO),
            "max_statement_time = 0.001"
        );
    }

    #[test]
    fn only_the_string_modes_are_removed() {
        let strip = |mode| without_string_modes(mode).unwrap();
        assert_eq!(strip(""), "");
        assert_eq!(strip("NO_BACKSLASH_ESCAPES"), "");
        assert_eq!(
            strip("STRICT_TRANS_TABLES,ANSI_QUOTES,ONLY_FULL_GROUP_BY"),
            "STRICT_TRANS_TABLES,ONLY_FULL_GROUP_BY"
        );
        // Entries that merely contain a banned name stay.
        assert_eq!(strip("ANSI_QUOTES,ANSI,MY_ANSI"), "MY_ANSI");
        assert_eq!(
            strip("ORACLE,MSSQL,POSTGRESQL,DB2,MAXDB,STRICT_ALL_TABLES"),
            "STRICT_ALL_TABLES"
        );
    }

    #[test]
    fn a_mode_that_is_not_a_name_is_refused() {
        assert!(without_string_modes("A',@x:='").is_err());
    }

    #[test]
    fn one_statement_sets_mode_and_timeout() {
        assert_eq!(
            mode_and_timeout(false, Duration::from_secs(2), "STRICT_TRANS_TABLES,ANSI").unwrap(),
            "SET SESSION sql_mode = 'STRICT_TRANS_TABLES', max_execution_time = 2000"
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
        use crate::lending::waiting;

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

        /// The server may hang up on a connection that waits in the pool. The
        /// next query then gets another one.
        #[tokio::test]
        async fn a_connection_the_server_closed_is_replaced() {
            let url = std::env::var("MIJHAR_TEST_URL").expect("MIJHAR_TEST_URL");
            let options = connect_options(&url).unwrap();
            let pool = pool(options.clone(), 1, Duration::from_secs(5));
            let number = "SELECT CAST(CONNECTION_ID() AS SIGNED)";
            let closed = one_i64(&mut pool.acquire().await.unwrap(), number).await;
            while pool.num_idle() == 0 {
                tokio::time::sleep(Duration::from_millis(5)).await;
            }
            let mut other = MySqlConnection::connect_with(&options).await.unwrap();
            other
                .execute(sqlx::AssertSqlSafe(format!("KILL {closed}")))
                .await
                .unwrap();
            let next = one_i64(&mut pool.acquire().await.unwrap(), number).await;
            assert_ne!(next, closed);
        }

        /// How often the connection was asked whether it still works.
        async fn asked(conn: &mut MySqlConnection) -> u64 {
            let count = "SHOW SESSION STATUS LIKE 'Com_admin_commands'";
            let row = conn.fetch_one(count).await.unwrap();
            row.try_get::<String, _>(1).unwrap().parse().unwrap()
        }

        /// The cards of a dashboard wait for one another's connections.
        #[tokio::test]
        async fn a_connection_somebody_waits_for_is_not_asked_again() {
            let url = std::env::var("MIJHAR_TEST_URL").expect("MIJHAR_TEST_URL");
            let pool = pool(connect_options(&url).unwrap(), 1, Duration::from_secs(5));
            let mut first = pool.acquire().await.unwrap();
            let before = asked(&mut first).await;
            let (second, ()) = tokio::join!(waiting(pool.acquire()), async { drop(first) });
            // Once, on its way back.
            assert_eq!(asked(&mut second.unwrap()).await, before + 1);
            while pool.num_idle() == 0 {
                tokio::time::sleep(Duration::from_millis(5)).await;
            }
            let mut third = waiting(pool.acquire()).await.unwrap();
            assert_eq!(asked(&mut third).await, before + 3);
        }

        /// The visitor left, and the answer to their query does not come.
        #[tokio::test]
        async fn a_connection_whose_answer_does_not_end_is_replaced() {
            let url = std::env::var("MIJHAR_TEST_URL").expect("MIJHAR_TEST_URL");
            let pool = pool(connect_options(&url).unwrap(), 1, Duration::from_secs(1));
            let mut conn = pool.acquire().await.unwrap();
            // Without the limit of the server itself, which ends it in time.
            // MySQL knows the first of these names and MariaDB the second.
            let first = conn.execute("SET SESSION max_execution_time = 0").await;
            let second = conn.execute("SET SESSION max_statement_time = 0").await;
            assert!(first.is_ok() != second.is_ok());
            let asked = conn.fetch_one("SELECT SLEEP(20)");
            let left = tokio::time::timeout(Duration::from_millis(200), asked).await;
            assert!(left.is_err());
            drop(conn);
            let next = tokio::time::timeout(Duration::from_secs(5), pool.acquire()).await;
            assert!(next.is_ok_and(|conn| conn.is_ok()));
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
            for banned in STRING_MODES {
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

        /// MariaDB's combination modes expand to a list with `ANSI_QUOTES`;
        /// MySQL 8 has none of them, so the case is skipped there.
        async fn assert_mariadb_combination_dropped(combination: &str) {
            let mut conn = session(Duration::from_secs(5)).await;
            let version: String = conn
                .fetch_one("SELECT VERSION()")
                .await
                .unwrap()
                .try_get(0)
                .unwrap();
            if version.contains("MariaDB") {
                assert_string_modes_dropped(&format!("STRICT_TRANS_TABLES,{combination}")).await;
            }
        }

        #[tokio::test]
        async fn the_session_drops_oracle_on_mariadb() {
            assert_mariadb_combination_dropped("ORACLE").await;
        }

        #[tokio::test]
        async fn the_session_drops_mssql_on_mariadb() {
            assert_mariadb_combination_dropped("MSSQL").await;
        }

        #[tokio::test]
        async fn the_session_drops_postgresql_on_mariadb() {
            assert_mariadb_combination_dropped("POSTGRESQL").await;
        }

        #[tokio::test]
        async fn the_session_drops_db2_and_maxdb_on_mariadb() {
            assert_mariadb_combination_dropped("DB2").await;
            assert_mariadb_combination_dropped("MAXDB").await;
        }

        /// sqlx logs a statement slower than a second at WARN with its whole
        /// SQL, which for a project is the administrator's query text.
        #[tokio::test]
        async fn a_slow_statement_leaves_no_sql_in_the_log() {
            use crate::log_probe::{MARKER, capture};

            let sql = "SELECT /* MIJHAR_LOG_MARKER */ SLEEP(1.2)";
            let url = std::env::var("MIJHAR_TEST_URL").expect("MIJHAR_TEST_URL");

            // The control: options as sqlx makes them log the marker, so the
            // capture is known to see this line when it is there.
            let (log, guard) = capture();
            let plain = MySqlConnectOptions::from_str(&url).unwrap();
            let mut conn = MySqlConnection::connect_with(&plain).await.unwrap();
            conn.fetch_one(sql).await.unwrap();
            drop(guard);
            assert!(log.text().contains(MARKER), "{}", log.text());

            let (log, _guard) = capture();
            let mut conn = session(Duration::from_secs(5)).await;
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

            let (execution, log) = run_logged(SourceKind::MySql, "mijhar_test").await;
            assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
            assert!(log.contains("query finished"), "{log}");
            assert!(log.contains("project_id=7"), "{log}");
            assert!(!log.contains(MARKER), "{log}");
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
