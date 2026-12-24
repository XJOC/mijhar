//! What keeps a SQLite file safe and the server alive. The session options
//! leave `ATTACH` and `VACUUM INTO` open (the first test shows it), so the
//! guard is the first wall against them and SQLite's own authorizer the second
//! (`sqlite/authorizer/tests.rs` shows the engine's connections refusing both,
//! with the guard out of the way). The rest of the walls are checked one by
//! one: the file stays as it was, a name that is not a regular file is not
//! opened, a query is cut at its deadline, and one that wants a gigabyte does
//! not get it.

mod leaving;
#[cfg(test)]
mod sqlite_support;

use std::time::{Duration, Instant};

use bi_engine::EngineError;
use bi_engine::executor::{Format, Status};
use bi_engine::source::Sources;
use leaving::left_after;
use sqlite_support::{
    FOLDER, HEAVY, LINK, LOCKED, MISSING, NOT_A_DATABASE, NOT_SQLITE, PIPE, RELATIVE, REPLACED,
    SALES, SWAP, UNSET, WITH_OPTIONS, fixtures, json_of, project, run, run_in, sales, snapshot,
};
use sqlx::Connection as _;
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};

/// A connection with the engine's session options and nothing else: no guard in
/// front of it and no authorizer on it.
async fn engine_connection() -> Result<SqliteConnection, sqlx::Error> {
    let options = SqliteConnectOptions::new()
        .filename(&fixtures().sales)
        .read_only(true)
        .pragma("query_only", "ON");
    SqliteConnection::connect_with(&options).await
}

#[tokio::test]
async fn the_session_options_alone_stop_a_write_but_not_attach_or_vacuum_into() {
    let dir = &fixtures().dir;
    let mut conn = engine_connection().await.unwrap();
    for sql in [
        "INSERT INTO customers VALUES (9, 'x', 'y')",
        "CREATE TABLE t (a)",
        "DROP TABLE customers",
        "UPDATE orders SET total = 0",
        "PRAGMA journal_mode = WAL",
    ] {
        let attempt = sqlx::query(sqlx::AssertSqlSafe(sql))
            .execute(&mut conn)
            .await;
        assert!(attempt.is_err(), "{sql}");
    }
    // These two get through the options, which is why the guard refuses them
    // and the engine adds the authorizer.
    let other = fixtures().other.display().to_string();
    let attach = format!("ATTACH DATABASE '{other}' AS o");
    sqlx::query(sqlx::AssertSqlSafe(attach))
        .execute(&mut conn)
        .await
        .unwrap();
    let secret: String = sqlx::query_scalar("SELECT x FROM o.secret")
        .fetch_one(&mut conn)
        .await
        .unwrap();
    assert_eq!(secret, "hidden");
    let copy = dir.join("copy-made-by-vacuum.db");
    let vacuum = format!("VACUUM INTO '{}'", copy.display());
    let _ = sqlx::query(sqlx::AssertSqlSafe(vacuum))
        .execute(&mut conn)
        .await;
    let made = copy.exists();
    let _ = std::fs::remove_file(&copy);
    assert!(
        made,
        "VACUUM INTO made no file; the guard may drop this wall's test"
    );
}

#[tokio::test]
async fn every_refusal_blocks_the_query_and_leaves_the_folder_as_it_was() {
    let before = (snapshot(&fixtures().sales), snapshot(&fixtures().other));
    let other = fixtures().other.display().to_string();
    let copy = fixtures().dir.join("copy.db").display().to_string();
    let sources = Sources::new();
    let project = sales(10);
    for sql in [
        format!("ATTACH '{other}' AS o"),
        format!("ATTACH DATABASE '{other}' AS o; SELECT * FROM o.secret"),
        "SELECT * FROM o.secret".to_owned(),
        "DETACH o".to_owned(),
        "PRAGMA query_only = OFF".to_owned(),
        "PRAGMA database_list".to_owned(),
        "SELECT * FROM pragma_database_list".to_owned(),
        "SELECT file FROM pragma_database_list()".to_owned(),
        format!("VACUUM INTO '{copy}'"),
        "VACUUM".to_owned(),
        "REINDEX".to_owned(),
        "ANALYZE".to_owned(),
        "SELECT name FROM sqlite_master".to_owned(),
        "SELECT name FROM 'sqlite_master'".to_owned(),
        "SELECT name FROM main.sqlite_schema".to_owned(),
        "SELECT * FROM dbstat".to_owned(),
        "SELECT load_extension('x')".to_owned(),
        "SELECT sqlite_version()".to_owned(),
        "SELECT zeroblob(1000000000)".to_owned(),
        "SELECT randomblob(1000000000)".to_owned(),
        "INSERT INTO customers VALUES (9, 'x', 'y')".to_owned(),
        "DELETE FROM orders".to_owned(),
        "CREATE TABLE t (a)".to_owned(),
        "SELECT 1; SELECT 2".to_owned(),
        "SELECT 1\0; SELECT 2".to_owned(),
    ] {
        let execution = run_in(&sources, &project, &sql, Format::Json).await;
        assert_eq!(
            execution.status,
            Status::Blocked,
            "{sql:?}: {:?}",
            execution.error
        );
        assert!(execution.output.is_none(), "{sql:?}");
    }
    let after = (snapshot(&fixtures().sales), snapshot(&fixtures().other));
    assert!(before == after, "a file changed");
    assert!(
        !fixtures().dir.join("copy.db").exists(),
        "VACUUM INTO made a file"
    );
}

#[tokio::test]
async fn a_file_that_is_missing_or_not_a_regular_file_is_not_opened_or_made() {
    let sources = Sources::new();
    for (key, expected) in [
        (MISSING, EngineError::SourceUnavailable),
        (FOLDER, EngineError::SourceNotConfigured),
        (PIPE, EngineError::SourceNotConfigured),
        (RELATIVE, EngineError::SourceNotConfigured),
        (WITH_OPTIONS, EngineError::SourceNotConfigured),
        (NOT_SQLITE, EngineError::SourceNotConfigured),
        (UNSET, EngineError::SourceNotConfigured),
    ] {
        let started = Instant::now();
        let execution = run_in(&sources, &project(20, key), "SELECT 1", Format::Json).await;
        assert_eq!(execution.error.as_ref(), Some(&expected), "{key}");
        assert_eq!(execution.status, Status::Error, "{key}");
        // The pipe would hold the open for good; it is refused first.
        assert!(started.elapsed() < Duration::from_secs(5), "{key}");
        let message = execution
            .error
            .as_ref()
            .map(ToString::to_string)
            .unwrap_or_default();
        for secret in ["s3cret", "sales.db", "missing", "MIJHAR", "mode=rwc", "/"] {
            assert!(!message.contains(secret), "{key}: {message}");
        }
        sources.invalidate(20).await;
    }
    // Other tests make files in this folder meanwhile, so only these are named.
    assert!(
        !fixtures().dir.join("missing.db").exists(),
        "a file was made"
    );
    assert!(!fixtures().dir.join("sales.db?mode=rwc").exists());
}

#[tokio::test]
async fn a_file_that_is_not_a_database_is_an_error_that_shows_none_of_it() {
    fixtures();
    let execution = run_in(
        &Sources::new(),
        &project(35, NOT_A_DATABASE),
        "SELECT 1",
        Format::Json,
    )
    .await;
    assert_eq!(execution.status, Status::Error);
    let message = execution
        .error
        .as_ref()
        .map(ToString::to_string)
        .unwrap_or_default();
    assert!(!message.contains("s3cret"), "{message}");
}

#[tokio::test]
async fn a_link_to_the_file_opens_it() {
    fixtures();
    let execution = run_in(
        &Sources::new(),
        &project(30, LINK),
        "SELECT count(*) FROM customers",
        Format::Json,
    )
    .await;
    assert_eq!(json_of(&execution)["rows"][0][0], 3);
}

#[tokio::test]
async fn a_file_replaced_by_a_folder_after_the_first_query_is_refused() {
    fixtures();
    let dir = fixtures().dir.join("swap");
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("swap.db");
    std::fs::copy(&fixtures().sales, &path).unwrap();
    // The variable names this file; the test owns the folder around it.
    let sources = Sources::new();
    let swapped = project(40, SWAP);
    let first = run_in(
        &sources,
        &swapped,
        "SELECT count(*) FROM customers",
        Format::Json,
    )
    .await;
    assert_eq!(json_of(&first)["rows"][0][0], 3);
    std::fs::remove_file(&path).unwrap();
    std::fs::create_dir(&path).unwrap();
    let again = run_in(&sources, &swapped, "SELECT 1", Format::Json).await;
    assert_eq!(again.error, Some(EngineError::SourceNotConfigured));
    std::fs::remove_dir(&path).unwrap();
    let gone = run_in(&sources, &swapped, "SELECT 1", Format::Json).await;
    assert_eq!(gone.error, Some(EngineError::SourceUnavailable));
}

#[tokio::test]
async fn a_file_renamed_over_is_read_again_once_the_pool_is_closed() {
    // A connection holds the file it opened, so one already open may go on
    // reading the old one. Closing the pool, which saving the project does,
    // opens the new one; and the pool lets no connection live past minutes.
    fixtures();
    let dir = &fixtures().dir;
    let (path, fresh) = (dir.join("replaced.db"), dir.join("replaced-new.db"));
    std::fs::copy(&fixtures().sales, &path).unwrap();
    std::fs::copy(&fixtures().other, &fresh).unwrap();
    let sources = Sources::new();
    let project = project(45, REPLACED);
    let first = run_in(
        &sources,
        &project,
        "SELECT count(*) FROM customers",
        Format::Json,
    )
    .await;
    assert_eq!(json_of(&first)["rows"][0][0], 3);
    std::fs::rename(&fresh, &path).unwrap();
    sources.invalidate(45).await;
    let seen = run_in(&sources, &project, "SELECT x FROM secret", Format::Json).await;
    assert_eq!(json_of(&seen)["rows"][0][0], "hidden");
}

#[tokio::test]
async fn a_query_that_never_ends_is_cut_by_sqlite_itself_at_the_timeout() {
    let mut slow = sales(50);
    slow.query_timeout = Duration::from_millis(400);
    let sources = Sources::new();
    let started = Instant::now();
    let sql =
        "WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c) SELECT count(*) FROM c";
    let execution = run_in(&sources, &slow, sql, Format::Json).await;
    assert_eq!(execution.status, Status::Timeout, "{:?}", execution.error);
    assert!(
        started.elapsed() < Duration::from_secs(5),
        "{:?}",
        started.elapsed()
    );
    // The thread that ran it was stopped, not left spinning: the next query
    // of the same project answers at once, on a connection of its own.
    let started = Instant::now();
    let next = run_in(
        &sources,
        &slow,
        "SELECT count(*) FROM customers",
        Format::Json,
    )
    .await;
    assert_eq!(json_of(&next)["rows"][0][0], 3);
    assert!(
        started.elapsed() < Duration::from_secs(2),
        "{:?}",
        started.elapsed()
    );
}

#[tokio::test]
async fn a_lock_another_program_holds_ends_in_a_timeout_not_a_hang() {
    // The default journal makes a reader wait for a writer that holds the
    // file: the file here is not in WAL mode.
    let copy = fixtures().dir.join("locked.db");
    std::fs::copy(&fixtures().sales, &copy).unwrap();
    let options = SqliteConnectOptions::new().filename(&copy);
    let mut writer = SqliteConnection::connect_with(&options).await.unwrap();
    sqlx::query("BEGIN EXCLUSIVE")
        .execute(&mut writer)
        .await
        .unwrap();

    let mut waiting = project(60, LOCKED);
    waiting.query_timeout = Duration::from_millis(600);
    let started = Instant::now();
    let execution = run_in(
        &Sources::new(),
        &waiting,
        "SELECT count(*) FROM customers",
        Format::Json,
    )
    .await;
    assert_eq!(execution.status, Status::Timeout, "{:?}", execution.error);
    assert!(
        started.elapsed() < Duration::from_secs(5),
        "{:?}",
        started.elapsed()
    );

    sqlx::query("ROLLBACK").execute(&mut writer).await.unwrap();
    let freed = run_in(
        &Sources::new(),
        &waiting,
        "SELECT count(*) FROM customers",
        Format::Json,
    )
    .await;
    assert_eq!(json_of(&freed)["rows"][0][0], 3);
}

#[tokio::test]
async fn a_value_of_a_gigabyte_fails_the_query_and_not_the_server() {
    let _turn = HEAVY.lock().await;
    // Past the heap limit the query fails with `out of memory`; a value under
    // it passes. Both on the same project, one after the other.
    let sources = Sources::new();
    let project = sales(70);
    for sql in [
        "SELECT length(printf('%.*c', 300000000, 'x'))",
        "WITH RECURSIVE t(s) AS (SELECT 'x' UNION ALL SELECT s || s FROM t WHERE length(s) < 400000000) \
         SELECT length(max(s)) FROM t",
        "SELECT length(replace(printf('%.*c', 80000000, 'a'), 'a', 'bbbb'))",
    ] {
        let execution = run_in(&sources, &project, sql, Format::Json).await;
        assert_eq!(
            execution.status,
            Status::Error,
            "{sql}: {:?}",
            execution.error
        );
        assert_eq!(execution.error, Some(EngineError::QueryFailed), "{sql}");
    }
    let small = run_in(
        &sources,
        &project,
        "SELECT length(printf('%.*c', 20000000, 'x'))",
        Format::Json,
    )
    .await;
    assert_eq!(json_of(&small)["rows"][0][0], 20_000_000);
}

#[tokio::test]
async fn a_sort_too_big_for_memory_fails_and_does_not_fill_the_disk() {
    let _turn = HEAVY.lock().await;
    // 100,000 rows of 2 KB each is 200 MB to sort, past the heap limit. With
    // temporary files it would be written beside the server and succeed.
    let sources = Sources::new();
    let project = sales(75);
    let big = "SELECT count(*) FROM (SELECT n, printf('%.*c', 2000, 'x') || n AS s FROM numbers ORDER BY s DESC)";
    let execution = run_in(&sources, &project, big, Format::Json).await;
    assert_eq!(
        execution.error,
        Some(EngineError::QueryFailed),
        "{:?}",
        execution.status
    );
    // SQLite names its temporary files `etilqs_*`; none is left behind.
    let leftover = std::fs::read_dir(std::env::temp_dir())
        .map(|dir| {
            dir.filter_map(Result::ok)
                .filter(|entry| entry.file_name().to_string_lossy().starts_with("etilqs_"))
                .count()
        })
        .unwrap_or(0);
    assert_eq!(leftover, 0);
    // A sort that fits is fine, on the same project afterwards.
    let small = run_in(
        &sources,
        &project,
        "SELECT n FROM numbers ORDER BY n DESC LIMIT 2",
        Format::Json,
    )
    .await;
    assert_eq!(
        json_of(&small)["rows"],
        serde_json::json!([[100_000], [99_999]])
    );
}

#[tokio::test]
async fn a_blob_larger_than_the_output_cuts_its_row_and_one_that_fits_is_whole() {
    let _turn = HEAVY.lock().await;
    let mut project = sales(78);
    project.limits.max_bytes = 100_000;
    let sources = Sources::new();
    let cut = run_in(
        &sources,
        &project,
        "SELECT id, b FROM blobs ORDER BY id",
        Format::Json,
    )
    .await;
    assert_eq!(cut.status, Status::Truncated, "{:?}", cut.error);
    assert_eq!(cut.rows, 0);
    project.limits.max_bytes = 8 << 20;
    let whole = run_in(
        &sources,
        &project,
        "SELECT id, b FROM blobs ORDER BY id",
        Format::Json,
    )
    .await;
    let value = json_of(&whole);
    assert_eq!(value["rows"].as_array().map(Vec::len), Some(2));
    assert_eq!(
        value["rows"][0][1].as_str().map(str::len),
        Some(2 + 6_000_000)
    );
    assert_eq!(value["rows"][1][1], "\\x01");
    // Bytes that are not text, longer than the output, are cut the same way.
    project.limits.max_bytes = 100_000;
    let text = "SELECT CAST(b || x'ff' AS TEXT) FROM blobs WHERE id = 1";
    let bad = run_in(&sources, &project, text, Format::Json).await;
    assert_eq!(bad.status, Status::Truncated, "{:?}", bad.error);
}

#[tokio::test]
async fn rows_are_read_one_by_one_and_the_limits_cut_the_read() {
    let mut project = sales(80);
    project.limits.max_rows = 1000;
    let execution = run_in(
        &Sources::new(),
        &project,
        "SELECT n FROM numbers",
        Format::Json,
    )
    .await;
    assert_eq!(execution.status, Status::Truncated);
    assert_eq!(execution.rows, 1000);

    project.limits.max_rows = 1_000_000;
    project.limits.max_bytes = 4096;
    let execution = run_in(
        &Sources::new(),
        &project,
        "SELECT n FROM numbers",
        Format::Csv,
    )
    .await;
    assert_eq!(execution.status, Status::Truncated);
    assert!(execution.rows < 1000, "{}", execution.rows);

    // The cut connection was closed, not given back: the project still runs.
    let sources = Sources::new();
    let first = run_in(&sources, &project, "SELECT n FROM numbers", Format::Csv).await;
    assert_eq!(first.status, Status::Truncated);
    project.limits.max_bytes = 1 << 20;
    let whole = run_in(
        &sources,
        &project,
        "SELECT count(*) FROM numbers",
        Format::Json,
    )
    .await;
    assert_eq!(json_of(&whole)["rows"][0][0], 100_000);
}

/// The next query takes the same connection at once, and gets its own answer.
#[tokio::test]
async fn a_query_left_at_any_point_spoils_no_other() {
    let sources = Sources::new();
    let mut project = project(92, SALES);
    project.max_connections = 1;
    for waits in 0.. {
        let sql = format!("SELECT n, {waits} AS waits FROM numbers WHERE n <= 5");
        let query = run_in(&sources, &project, &sql, Format::Json);
        let ended = left_after(waits, query).await;
        let next = run_in(&sources, &project, "SELECT 6 * 7", Format::Json).await;
        assert_eq!(json_of(&next)["rows"][0][0], 42, "left after {waits} waits");
        if let Some(run) = ended {
            assert_eq!(json_of(&run)["rows"][4][0], 5);
            break;
        }
    }
}

#[tokio::test]
async fn one_project_does_not_see_the_pool_of_another() {
    fixtures();
    let sources = Sources::new();
    let (a, b) = (project(90, SALES), project(91, SALES));
    for p in [&a, &b] {
        let execution = run_in(&sources, p, "SELECT count(*) FROM customers", Format::Json).await;
        assert_eq!(json_of(&execution)["rows"][0][0], 3);
    }
    sources.invalidate(90).await;
    let again = run_in(&sources, &a, "SELECT count(*) FROM customers", Format::Json).await;
    assert_eq!(json_of(&again)["rows"][0][0], 3);
    // Whatever is run here, the file is the same afterwards.
    let _ = run("SELECT 1", Format::Json).await;
}
