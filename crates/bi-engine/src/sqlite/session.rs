//! How a project's SQLite file is opened and what every connection to it is
//! set to before its first query: read-only, never created, allowed to read
//! and nothing else (`authorizer`), and cut off at the query's deadline by
//! SQLite itself, since there is no server to do it.

use std::path::Path;
use std::time::Duration;

use sqlx::ConnectOptions;
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection, SqlitePool, SqlitePoolOptions};
use tokio::time::Instant;

use crate::EngineError;
use crate::sqlite::authorizer;

/// Each connection keeps its own statement cache, so the default of 100
/// multiplies by every open connection of every project.
const STATEMENT_CACHE: usize = 16;

/// Rows `sqlx` may hold between the thread that reads the file and the one
/// that writes the output, each a copy in SQLite's memory. 50 by default. A
/// row at a time reads 100,000 small rows three times slower than 16 do (a
/// thread switch for each), and 16 is as fast as 50 with a third of the room.
const ROW_BUFFER: usize = 16;

/// The page cache of one connection, in KiB (a negative `cache_size` counts
/// KiB, a positive one pages), as the application's own database is set.
const CACHE_KIB: &str = "-1024";

/// What SQLite may allocate in this process, in bytes. SQLite runs inside the
/// server, so one query that builds a huge value (`printf` with a wide field,
/// a text that doubles in a recursive CTE) would take the memory of every
/// other request, up to 1 GB for one value. Past the limit the query fails
/// with `out of memory`. The limit is for the process, so it covers the
/// application's own database too, which stays far below it, and a limit that
/// is already lower is kept.
const HEAP_LIMIT: u64 = 128 << 20;

/// Most connections to one file, whatever the project asks: each is a thread
/// of `sqlx` (and its stack) for as long as it is open, and no more queries
/// than the server's own limit run at once anyway.
const MAX_CONNECTIONS: u32 = 16;

/// A connection holds the file it opened, not the name: a file that is
/// replaced (a fresh copy renamed over it, as backup and deploy scripts do)
/// is read as it was by every connection already open. So none lives long,
/// and an idle one, which holds a thread and a cache, goes sooner. Saving the
/// project closes the pool at once.
const MAX_LIFETIME: Duration = Duration::from_secs(300);
const IDLE_TIMEOUT: Duration = Duration::from_secs(60);

/// SQLite asks the progress handler this often, in virtual machine steps.
const PROGRESS_STEPS: i32 = 1_000;

/// Primary result codes: `SQLITE_BUSY` (another connection holds a lock past
/// the busy timeout) and `SQLITE_INTERRUPT` (the progress handler said stop).
/// Both mean the query ran out of time.
const BUSY: i64 = 5;
const INTERRUPT: i64 = 9;

/// The file a project's `sqlite://` URL names, opened read-only. The path is
/// taken as it is written, with no `%` decoding and no `?`, so the file
/// checked is the file opened, and a name that starts with `file:` cannot
/// turn into options (`sqlx` opens every name as a URI). The error carries
/// nothing from the URL.
pub(crate) fn connect_options(
    url: &str,
    busy_timeout: Duration,
) -> Result<SqliteConnectOptions, EngineError> {
    let path = url
        .trim()
        .strip_prefix("sqlite://")
        .filter(|path| path.starts_with('/') && !path.contains(['\0', '?']))
        .ok_or(EngineError::SourceNotConfigured)?;
    Ok(SqliteConnectOptions::new()
        .filename(path)
        .read_only(true)
        .create_if_missing(false)
        .statement_cache_capacity(STATEMENT_CACHE)
        .row_buffer_size(ROW_BUFFER)
        .busy_timeout(busy_timeout)
        // `query_only` is the second lock after the open flag, and
        // `trusted_schema` off keeps the views and triggers of a file that is
        // not ours from calling a function that is not marked safe.
        .pragma("query_only", "ON")
        .pragma("trusted_schema", "OFF")
        .pragma("cache_size", CACHE_KIB)
        // A sort or a grouping that outgrows its memory writes temporary files
        // beside the server, as large as the data and with no limit but the
        // disk. In memory it is held to the heap limit and fails when it
        // does not fit, as a query that wants a gigabyte does.
        .pragma("temp_store", "MEMORY")
        .pragma("hard_heap_limit", HEAP_LIMIT.to_string())
        // The SQL here is the administrator's query text. sqlx would write it
        // to the log at DEBUG, and at WARN when a statement runs over a
        // second; the server logs the result of each run without the SQL.
        .disable_statement_logging())
}

/// A pool that connects on first use. Each connection is a thread of `sqlx`.
pub(crate) fn pool(options: SqliteConnectOptions, max_connections: u32) -> SqlitePool {
    SqlitePoolOptions::new()
        .max_connections(max_connections.clamp(1, MAX_CONNECTIONS))
        .min_connections(0)
        .max_lifetime(MAX_LIFETIME)
        .idle_timeout(IDLE_TIMEOUT)
        // A file does not hang up between two queries, and asking first would
        // cost each one a trip to the connection's thread.
        .test_before_acquire(false)
        // After the pragmas above ran, which the authorizer would refuse, and
        // before the pool gives the connection to anyone.
        .after_connect(|conn, _meta| Box::pin(authorizer::install(conn)))
        .connect_lazy_with(options)
}

/// The file must still be a regular file before a connection is taken. A path
/// that became a pipe would hang the thread that opens it for good, and one
/// that became a folder or a device is not what the administrator named.
pub(crate) fn check_file(path: &Path) -> Result<(), EngineError> {
    match std::fs::metadata(path) {
        Ok(meta) if meta.is_file() => Ok(()),
        Ok(_) => {
            tracing::warn!("project database path is not a regular file");
            Err(EngineError::SourceNotConfigured)
        }
        Err(error) => {
            tracing::warn!(kind = ?error.kind(), "project database file cannot be read");
            Err(EngineError::SourceUnavailable)
        }
    }
}

/// Makes SQLite stop the statement that runs on `conn` at `deadline`. Checked
/// between virtual machine steps, so one long call of a function is not cut.
pub(crate) async fn stop_at(
    conn: &mut SqliteConnection,
    deadline: Instant,
) -> Result<(), sqlx::Error> {
    let end = deadline.into_std();
    let mut handle = conn.lock_handle().await?;
    handle.set_progress_handler(PROGRESS_STEPS, move || std::time::Instant::now() < end);
    Ok(())
}

/// Takes the handler off, so a connection that goes back to the pool carries
/// no old deadline.
pub(crate) async fn stop_never(conn: &mut SqliteConnection) -> Result<(), sqlx::Error> {
    conn.lock_handle().await?.remove_progress_handler();
    Ok(())
}

/// True when SQLite stopped the statement for time: the progress handler, or
/// a lock another connection held past the busy timeout.
pub(crate) fn is_timeout(error: &sqlx::Error) -> bool {
    result_code(error).is_some_and(|code| matches!(code, BUSY | INTERRUPT))
}

/// The primary result code of a database error. `sqlx` gives the extended one
/// as text, whose low byte is the primary.
pub(crate) fn result_code(error: &sqlx::Error) -> Option<i64> {
    let code = error.as_database_error()?.code()?;
    code.parse::<i64>().ok().map(|extended| extended & 0xff)
}

#[cfg(test)]
mod tests {
    use super::*;

    const WAIT: Duration = Duration::from_secs(1);

    fn options(url: &str) -> Result<SqliteConnectOptions, EngineError> {
        connect_options(url, WAIT)
    }

    #[test]
    fn an_absolute_path_after_sqlite_is_the_file() {
        let options = options("sqlite:///data/sales.db").unwrap();
        assert_eq!(options.get_filename(), Path::new("/data/sales.db"));
        // Spaces and `%` are part of the name: nothing is decoded.
        let options = self::options("sqlite:///data/a b%20c.db").unwrap();
        assert_eq!(options.get_filename(), Path::new("/data/a b%20c.db"));
        // A shell leaves a newline behind a value read from a file.
        let options = self::options(" sqlite:///data/sales.db\n").unwrap();
        assert_eq!(options.get_filename(), Path::new("/data/sales.db"));
    }

    #[test]
    fn a_url_that_is_not_an_absolute_sqlite_path_is_not_configured() {
        for url in [
            "",
            "sales.db",
            "/data/sales.db",
            "sqlite:sales.db",
            "sqlite://sales.db",
            "sqlite://./sales.db",
            "sqlite:///data/sales.db?mode=rwc",
            "sqlite:///data/sales.db?",
            "sqlite:///data/sa\0les.db",
            "sqlite::memory:",
            "sqlite://:memory:",
            "mysql://reader:s3cret@db/sales",
            "SQLITE:///data/sales.db",
        ] {
            let error = options(url).unwrap_err();
            assert_eq!(error, EngineError::SourceNotConfigured, "{url:?}");
            assert!(!error.to_string().contains("s3cret"));
        }
    }

    #[test]
    fn a_name_that_starts_with_file_cannot_become_options() {
        // Not a path at all, so it never reaches `sqlx`, which would read
        // `file:` as a URI and apply the options after the question mark.
        for url in [
            "sqlite://file:/data/x.db?mode=rwc",
            "sqlite://file:/data/x.db",
        ] {
            assert_eq!(options(url).unwrap_err(), EngineError::SourceNotConfigured);
        }
    }

    #[tokio::test]
    async fn a_project_cannot_ask_for_a_thread_a_connection_without_end() {
        let options = || options("sqlite:///data/sales.db").unwrap();
        for (asked, got) in [(0, 1), (1, 1), (3, 3), (16, 16), (17, 16), (u32::MAX, 16)] {
            let pool = pool(options(), asked);
            assert_eq!(pool.options().get_max_connections(), got, "{asked}");
        }
    }

    #[tokio::test]
    async fn no_connection_outlives_a_replaced_file_for_long() {
        let pool = pool(options("sqlite:///data/sales.db").unwrap(), 2);
        assert_eq!(pool.options().get_max_lifetime(), Some(MAX_LIFETIME));
        assert_eq!(pool.options().get_idle_timeout(), Some(IDLE_TIMEOUT));
        assert!(MAX_LIFETIME <= Duration::from_secs(600));
    }

    #[test]
    fn the_file_is_read_only_and_never_created() {
        let options = options("sqlite:///data/sales.db").unwrap();
        let shown = format!("{options:?}");
        assert!(shown.contains("read_only: true"), "{shown}");
        assert!(shown.contains("create_if_missing: false"), "{shown}");
        assert!(shown.contains("immutable: false"), "{shown}");
    }

    #[test]
    fn only_a_regular_file_passes_the_check() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("a.db");
        std::fs::write(&file, b"").unwrap();
        assert_eq!(check_file(&file), Ok(()));
        assert_eq!(
            check_file(&dir.path().join("missing.db")),
            Err(EngineError::SourceUnavailable)
        );
        assert_eq!(
            check_file(dir.path()),
            Err(EngineError::SourceNotConfigured)
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_pipe_and_a_device_are_not_regular_files() {
        let dir = tempfile::tempdir().unwrap();
        let pipe = dir.path().join("pipe");
        let made = std::process::Command::new("mkfifo").arg(&pipe).status();
        if made.is_ok_and(|status| status.success()) {
            assert_eq!(check_file(&pipe), Err(EngineError::SourceNotConfigured));
        }
        assert_eq!(
            check_file(Path::new("/dev/null")),
            Err(EngineError::SourceNotConfigured)
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_link_to_a_regular_file_is_followed() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("real.db");
        let link = dir.path().join("link.db");
        std::fs::write(&file, b"").unwrap();
        std::os::unix::fs::symlink(&file, &link).unwrap();
        assert_eq!(check_file(&link), Ok(()));
    }
}
