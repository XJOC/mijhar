//! The walls of `authorizer`, on real SQLite files and with the guard out of
//! the way: each statement goes to a connection of the engine's own pool, which
//! is what the guard hands a query to once it has passed. A refusal by the
//! authorizer is result code 23 (`SQLITE_AUTH`), which no other wall gives, so
//! each test says which wall stopped the statement.

use std::path::{Path, PathBuf};
use std::time::Duration;

use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection, SqlitePool};
use sqlx::{AssertSqlSafe, Connection as _};
use tokio::sync::Mutex;
use tokio::time::Instant;

use super::*;
use crate::EngineError;
use crate::executor::{Fetched, Format, Sink};
use crate::limits::Limits;
use crate::log_probe::capture_all_threads;
use crate::sqlite::{catalog, read, session};
use crate::template::Rendered;

const AUTH: i64 = ffi::SQLITE_AUTH as i64;
const ERROR: i64 = ffi::SQLITE_ERROR as i64;
const TOO_BIG: i64 = ffi::SQLITE_TOOBIG as i64;

const LIMITS_OF_READ: Limits = Limits {
    max_rows: 1000,
    max_bytes: 1 << 20,
};

/// The values that take tens of megabytes share the process's heap limit, so
/// the tests that make them take turns.
static HEAVY: Mutex<()> = Mutex::const_new(());

const SALES: &str = r#"
CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, city TEXT, profile TEXT);
INSERT INTO customers VALUES
  (1, 'Ahmad', 'Riyadh', '{"tier":"gold","tags":["a","b"]}'),
  (2, 'ليلى', 'Jeddah', '{"tier":"silver","tags":[]}'),
  (3, 'Sami', 'Dammam', NULL);
CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers (id),
  total REAL,
  created_at TEXT
);
INSERT INTO orders VALUES
  (1, 1, 120.5, '2024-01-05 10:00:00'), (2, 1, 80, '2024-01-20 11:30:00'),
  (3, 2, 300.25, '2024-02-01 09:15:00'), (4, 3, 99.99, '2024-03-01 08:00:00');
CREATE INDEX orders_by_customer ON orders (customer_id);
CREATE VIEW big_orders AS SELECT id, total FROM orders WHERE total > 100;
CREATE VIEW unsafe_view AS SELECT load_extension('nope') AS x;
CREATE TABLE ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, note TEXT);
INSERT INTO ledger (note) VALUES ('a'), ('b');
CREATE VIRTUAL TABLE notes USING fts5 (body);
INSERT INTO notes VALUES ('the quick brown fox'), ('a lazy dog');
CREATE VIRTUAL TABLE docs USING fts4 (body);
INSERT INTO docs VALUES ('the quick brown fox'), ('a lazy dog');
CREATE VIRTUAL TABLE spots USING rtree (id, min_x, max_x, min_y, max_y);
INSERT INTO spots VALUES (1, 0, 2, 0, 2), (2, 5, 6, 5, 6);
-- Statistics tables SQLite itself reads when a file is opened.
ANALYZE;
"#;

const OTHER: &str = "CREATE TABLE secret (x TEXT); INSERT INTO secret VALUES ('hidden');";

struct Files {
    _dir: tempfile::TempDir,
    sales: PathBuf,
    other: PathBuf,
    copy: PathBuf,
}

async fn make(path: &Path, schema: &str) {
    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true);
    let mut conn = SqliteConnection::connect_with(&options).await.unwrap();
    sqlx::raw_sql(AssertSqlSafe(schema.to_owned()))
        .execute(&mut conn)
        .await
        .unwrap();
    conn.close().await.unwrap();
}

async fn files() -> Files {
    let dir = tempfile::tempdir().unwrap();
    let (sales, other) = (dir.path().join("sales.db"), dir.path().join("other.db"));
    make(&sales, SALES).await;
    make(&other, OTHER).await;
    Files {
        copy: dir.path().join("copy.db"),
        _dir: dir,
        sales,
        other,
    }
}

fn options_for(path: &Path) -> SqliteConnectOptions {
    let url = format!("sqlite://{}", path.display());
    session::connect_options(&url, Duration::from_secs(5)).unwrap()
}

fn pool_for(path: &Path, connections: u32) -> SqlitePool {
    session::pool(options_for(path), connections)
}

/// The result code SQLite gave to `sql` on a connection of the pool; `None` if
/// it ran.
async fn code_of(pool: &SqlitePool, sql: &str) -> Option<i64> {
    let mut conn = pool.acquire().await.unwrap();
    let attempt = sqlx::query(AssertSqlSafe(sql.to_owned()))
        .execute(&mut *conn)
        .await;
    match attempt {
        Ok(_) => None,
        Err(error) => Some(session::result_code(&error).unwrap_or(-1)),
    }
}

async fn read_sql(pool: &SqlitePool, sql: &str) -> Result<Fetched, EngineError> {
    let rendered = Rendered {
        sql: sql.to_owned(),
        binds: Vec::new(),
    };
    read::read(
        pool,
        &rendered,
        LIMITS_OF_READ,
        Sink::Buffer(Format::Json),
        None,
        Instant::now() + Duration::from_secs(20),
    )
    .await
}

/// The rows of a query that must run, as JSON.
async fn rows(pool: &SqlitePool, sql: &str) -> serde_json::Value {
    let fetched = read_sql(pool, sql)
        .await
        .unwrap_or_else(|error| panic!("{sql}: {error:?}"));
    let body = fetched.output.chunks.concat();
    serde_json::from_slice::<serde_json::Value>(&body).unwrap()["rows"].clone()
}

async fn assert_refused(pool: &SqlitePool, statements: &[&str]) {
    for sql in statements {
        assert_eq!(code_of(pool, sql).await, Some(AUTH), "{sql}");
    }
}

#[tokio::test]
async fn a_write_ddl_or_change_of_transaction_is_refused_by_sqlite_itself() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    assert_refused(
        &pool,
        &[
            "INSERT INTO customers (id, name) VALUES (9, 'x')",
            "REPLACE INTO customers (id, name) VALUES (1, 'x')",
            "WITH x AS (SELECT 8 AS id) INSERT INTO customers (id, name) SELECT id, 'x' FROM x",
            "UPDATE orders SET total = 0",
            "DELETE FROM orders",
            "CREATE TABLE t (a)",
            "CREATE TEMP TABLE t (a)",
            "CREATE TEMP VIEW v AS SELECT 1",
            "CREATE VIEW v AS SELECT 1",
            "CREATE INDEX i ON customers (city)",
            "CREATE TRIGGER g AFTER INSERT ON orders BEGIN SELECT 1; END",
            "CREATE VIRTUAL TABLE v USING fts5 (a)",
            "DROP TABLE customers",
            "DROP VIEW big_orders",
            "DROP INDEX orders_by_customer",
            "ALTER TABLE customers ADD COLUMN x",
            "ALTER TABLE customers RENAME TO c",
            "REINDEX",
            "ANALYZE",
            "BEGIN",
            "BEGIN IMMEDIATE",
            "SAVEPOINT s",
            "RELEASE s",
            "ROLLBACK",
            "COMMIT",
            // The second statement is the one refused.
            "SELECT 1; DELETE FROM orders",
        ],
    )
    .await;
}

#[tokio::test]
async fn attach_and_vacuum_are_refused_and_no_file_is_made_or_read() {
    let files = files().await;
    let before = std::fs::read(&files.other).unwrap();
    let pool = pool_for(&files.sales, 1);
    let (other, copy) = (files.other.display(), files.copy.display());
    let attaches = [
        format!("ATTACH '{other}' AS o"),
        format!("ATTACH DATABASE '{other}' AS o"),
        format!("ATTACH 'file:{other}?mode=ro' AS o"),
        "ATTACH ':memory:' AS m".to_owned(),
        // A temporary file of SQLite's own making.
        "ATTACH '' AS t".to_owned(),
        "DETACH o".to_owned(),
        format!("VACUUM INTO '{copy}'"),
        format!("VACUUM main INTO '{copy}'"),
        "VACUUM".to_owned(),
    ];
    for sql in &attaches {
        assert_eq!(code_of(&pool, sql).await, Some(AUTH), "{sql}");
    }
    // Nothing was attached, so the other file's table is unknown.
    assert_eq!(code_of(&pool, "SELECT x FROM o.secret").await, Some(ERROR));
    assert!(!files.copy.exists(), "VACUUM INTO made a file");
    assert_eq!(std::fs::read(&files.other).unwrap(), before);
}

/// Each wall of the two against `ATTACH` is enough alone, so losing one does
/// not open the other file.
#[tokio::test]
async fn the_authorizer_and_the_limit_each_stop_attach_alone() {
    let files = files().await;
    let attach = format!("ATTACH '{}' AS o", files.other.display());
    let (mut conn, mut other) = (
        SqliteConnection::connect_with(&options_for(&files.sales))
            .await
            .unwrap(),
        SqliteConnection::connect_with(&options_for(&files.sales))
            .await
            .unwrap(),
    );
    set_authorizer(conn.lock_handle().await.unwrap().as_raw_handle());
    set_limits(other.lock_handle().await.unwrap().as_raw_handle());
    for (conn, wanted) in [(&mut conn, AUTH), (&mut other, ERROR)] {
        let refused = sqlx::query(AssertSqlSafe(attach.clone()))
            .execute(&mut *conn)
            .await
            .unwrap_err();
        assert_eq!(session::result_code(&refused), Some(wanted));
    }
    // Control: with neither wall the session options let it through, which is
    // why the walls exist.
    let mut bare = SqliteConnection::connect_with(&options_for(&files.sales))
        .await
        .unwrap();
    sqlx::query(AssertSqlSafe(attach))
        .execute(&mut bare)
        .await
        .unwrap();
}

#[tokio::test]
async fn pragmas_are_refused_but_the_two_the_catalog_reads() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    assert_refused(
        &pool,
        &[
            "PRAGMA journal_mode = WAL",
            "PRAGMA query_only = OFF",
            "PRAGMA query_only",
            "PRAGMA writable_schema = ON",
            "PRAGMA user_version = 7",
            "PRAGMA user_version",
            "PRAGMA foreign_keys = OFF",
            "PRAGMA temp_store = FILE",
            "PRAGMA cache_size = 1000000",
            // The limits that hold the process, taken off.
            "PRAGMA hard_heap_limit = 0",
            "PRAGMA soft_heap_limit = 0",
            "PRAGMA threads = 4",
            "PRAGMA database_list",
            "PRAGMA table_info(customers)",
            "PRAGMA wal_checkpoint",
            "PRAGMA optimize",
            "PRAGMA integrity_check",
            "PRAGMA compile_options",
            "SELECT * FROM pragma_database_list",
            "SELECT file FROM pragma_database_list()",
            "SELECT * FROM pragma_table_info('customers')",
            "SELECT * FROM pragma_compile_options",
            "SELECT * FROM pragma_query_only",
            "SELECT * FROM pragma_data_version",
        ],
    )
    .await;
    for sql in [
        "PRAGMA table_xinfo(customers)",
        "PRAGMA foreign_key_list(orders)",
        "SELECT name FROM pragma_table_xinfo('customers')",
        "SELECT \"table\" FROM pragma_foreign_key_list('orders')",
        "SELECT name FROM sqlite_schema",
        "SELECT name FROM sqlite_master",
    ] {
        assert_eq!(code_of(&pool, sql).await, None, "{sql}");
    }
}

#[tokio::test]
async fn a_function_that_loads_code_or_reads_a_file_is_refused_by_sqlite_itself() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    // SQLite words a refused function its own way, with the plain error code.
    for sql in [
        "SELECT load_extension('x')",
        "SELECT load_extension('x', 'y')",
        "SELECT fts3_tokenizer('simple')",
        "SELECT sqlite_version()",
        "SELECT sqlite_source_id()",
        "SELECT sqlite_compileoption_used('x')",
        "SELECT zeroblob(10)",
        "SELECT randomblob(10)",
        "SELECT last_insert_rowid()",
        "SELECT changes()",
        "SELECT total_changes()",
        "SELECT length(zeroblob(10)) FROM customers",
        "SELECT name FROM customers WHERE zeroblob(1) IS NOT NULL",
        "SELECT count(*) FROM orders GROUP BY randomblob(1)",
    ] {
        let mut conn = pool.acquire().await.unwrap();
        let error = sqlx::query(AssertSqlSafe(sql.to_owned()))
            .execute(&mut *conn)
            .await
            .unwrap_err();
        assert_eq!(session::result_code(&error), Some(ERROR), "{sql}");
        assert!(
            error.to_string().contains("not authorized to use function"),
            "{sql}: {error}"
        );
    }
    // A table that describes the file's pages: the authorizer's own code.
    assert_refused(&pool, &["SELECT * FROM dbstat", "SELECT name FROM DBSTAT"]).await;
    // A view of the file that calls one is stopped, by the library's rule for
    // views before the authorizer's.
    assert_eq!(
        code_of(&pool, "SELECT * FROM unsafe_view").await,
        Some(ERROR)
    );
}

/// SQLite's own refusal, for the function that is off in every session: the
/// code is 1 when the library says no and 23 when the authorizer got there
/// first, which is what the test above relies on.
#[tokio::test]
async fn load_extension_without_the_authorizer_is_refused_by_the_library_with_another_code() {
    let files = files().await;
    let mut bare = SqliteConnection::connect_with(&options_for(&files.sales))
        .await
        .unwrap();
    let refused = sqlx::query("SELECT load_extension('x')")
        .execute(&mut bare)
        .await
        .unwrap_err();
    assert_eq!(session::result_code(&refused), Some(ERROR));
}

#[tokio::test]
async fn ordinary_reading_goes_on_as_before() {
    let files = files().await;
    let pool = pool_for(&files.sales, 2);
    let json = |text: &str| serde_json::from_str::<serde_json::Value>(text).unwrap();

    assert_eq!(
        rows(
            &pool,
            "SELECT c.name, sum(o.total) FROM customers c JOIN orders o ON o.customer_id = c.id \
             GROUP BY c.id HAVING sum(o.total) > 100 ORDER BY c.id"
        )
        .await,
        json(r#"[["Ahmad", 200.5], ["ليلى", 300.25]]"#)
    );
    // A view, a subquery and a recursive CTE.
    assert_eq!(
        rows(&pool, "SELECT count(*) FROM big_orders").await,
        json("[[2]]")
    );
    assert_eq!(
        rows(
            &pool,
            "WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c WHERE n < 5) \
             SELECT sum(n) FROM c WHERE n IN (SELECT id FROM orders)"
        )
        .await,
        json("[[10]]")
    );
    // Window functions.
    assert_eq!(
        rows(
            &pool,
            "SELECT id, row_number() OVER (ORDER BY total DESC), \
             sum(total) OVER (PARTITION BY customer_id) FROM orders ORDER BY id"
        )
        .await,
        json("[[1, 2, 200.5], [2, 4, 200.5], [3, 1, 300.25], [4, 3, 99.99]]")
    );
}

#[tokio::test]
async fn json_dates_and_text_functions_go_on_as_before() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    let json = |text: &str| serde_json::from_str::<serde_json::Value>(text).unwrap();
    // The operators that are functions underneath too.
    assert_eq!(
        rows(
            &pool,
            "SELECT profile ->> '$.tier', json_extract(profile, '$.tags[1]'), \
             (SELECT count(*) FROM json_each(profile, '$.tags')), \
             strftime('%Y-%m', '2024-02-10'), printf('%05.1f', 3.14159), \
             name LIKE 'a%', name GLOB 'S*', upper(city), typeof(profile), \
             coalesce(profile, 'none'), json_group_array(id) \
             FROM customers WHERE id = 1"
        )
        .await,
        json(
            r#"[["gold", "b", 2, "2024-02", "003.1", 1, 0, "RIYADH", "text", "{\"tier\":\"gold\",\"tags\":[\"a\",\"b\"]}", "[1]"]]"#
        )
    );
}

#[tokio::test]
async fn full_text_tables_and_the_files_own_tables_are_read_as_before() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    let json = |text: &str| serde_json::from_str::<serde_json::Value>(text).unwrap();
    // Full-text tables, whose modules read their own shadow tables.
    assert_eq!(
        rows(&pool, "SELECT rowid FROM notes WHERE notes MATCH 'fox'").await,
        json("[[1]]")
    );
    assert_eq!(
        rows(&pool, "SELECT rowid FROM docs WHERE docs MATCH 'dog'").await,
        json("[[2]]")
    );
    // A table with an autoincrement key keeps its counter table, and the file
    // keeps the statistics `ANALYZE` wrote: both are SQLite's own to read.
    assert_eq!(
        rows(&pool, "SELECT count(*) FROM ledger").await,
        json("[[2]]")
    );
    assert_eq!(
        rows(
            &pool,
            "SELECT count(*) FROM orders WHERE customer_id = 1 AND total > 50"
        )
        .await,
        json("[[2]]")
    );
}

/// A known cost of a read-only authorizer: the R*Tree module prepares the
/// `INSERT` it will need to write its nodes when the table is first used, and
/// the authorizer refuses it, so the table cannot be read. The tables beside it
/// can. Allowing the statement would mean allowing a write by name.
#[tokio::test]
async fn an_rtree_table_cannot_be_read_and_the_rest_of_the_file_can() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    assert_eq!(
        code_of(&pool, "SELECT id FROM spots WHERE min_x <= 1").await,
        Some(AUTH)
    );
    // Its shadow tables are plain tables, and the connection is none the worse.
    assert_eq!(
        code_of(&pool, "SELECT count(*) FROM spots_node").await,
        None
    );
    assert_eq!(code_of(&pool, "SELECT count(*) FROM orders").await, None);
    let loaded = catalog::load(&pool, Instant::now() + Duration::from_secs(10))
        .await
        .unwrap();
    assert!(loaded.table("spots").is_none());
    assert!(loaded.table("orders").is_some());
}

#[tokio::test]
async fn the_catalog_is_read_through_the_same_walls() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    let loaded = catalog::load(&pool, Instant::now() + Duration::from_secs(10))
        .await
        .unwrap();
    let orders = loaded.table("orders").unwrap();
    assert_eq!(
        orders
            .columns
            .iter()
            .map(|c| c.name.as_str())
            .collect::<Vec<_>>(),
        ["id", "customer_id", "total", "created_at"]
    );
    assert_eq!(orders.relations.len(), 1);
    assert_eq!(orders.relations[0].ref_table, "customers");
    assert!(loaded.table("big_orders").is_some_and(|table| table.view));
    // The view that calls a refused function is left out, as one the library
    // cannot read always was.
    assert!(loaded.table("unsafe_view").is_none());
    assert!(loaded.table("sqlite_stat1").is_none());
}

#[tokio::test]
async fn every_connection_of_the_pool_has_the_walls_even_when_taken_again() {
    let files = files().await;
    let pool = pool_for(&files.sales, 3);
    let attach = format!("ATTACH '{}' AS o", files.other.display());
    // Three at once, so each is a connection of its own.
    let mut held = Vec::new();
    for _ in 0..3 {
        held.push(pool.acquire().await.unwrap());
    }
    for conn in &mut held {
        let refused = sqlx::query(AssertSqlSafe(attach.clone()))
            .execute(&mut **conn)
            .await
            .unwrap_err();
        assert_eq!(session::result_code(&refused), Some(AUTH));
    }
    drop(held);
    // Then ones the pool gives back, and ones a closed pool opens afresh.
    for _ in 0..2 {
        assert_eq!(code_of(&pool, &attach).await, Some(AUTH));
    }
    pool.close().await;
    let fresh = pool_for(&files.sales, 1);
    assert_eq!(code_of(&fresh, &attach).await, Some(AUTH));
}

#[tokio::test]
async fn the_limits_are_what_the_table_says() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    let mut conn = pool.acquire().await.unwrap();
    let mut locked = conn.lock_handle().await.unwrap();
    let db = locked.as_raw_handle();
    for (limit, wanted) in LIMITS {
        // SAFETY: `db` is the handle of a connection locked by `locked`, and a
        // negative value only reads the limit.
        let current = unsafe { ffi::sqlite3_limit(db.as_ptr(), limit, -1) };
        assert_eq!(current, wanted, "limit {limit}");
    }
}

#[tokio::test]
async fn a_value_a_statement_or_an_expression_past_the_limits_fails_alone() {
    let _turn = HEAVY.lock().await;
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    // One value: 20 MB is a cell nobody shows and still fits, 40 MB does not,
    // however it is built.
    assert_eq!(
        rows(&pool, "SELECT length(printf('%.*c', 20000000, 'x'))").await,
        serde_json::json!([[20_000_000]])
    );
    for sql in [
        "SELECT length(printf('%.*c', 40000000, 'x'))",
        "SELECT length(replace(printf('%.*c', 20000000, 'a'), 'a', 'bb'))",
        "SELECT length(printf('%.*c', 20000000, 'x') || printf('%.*c', 20000000, 'y'))",
    ] {
        assert_eq!(code_of(&pool, sql).await, Some(TOO_BIG), "{sql}");
    }
    // The statement's own text.
    let padding = |n: usize| format!("SELECT 1 /* {} */", "x".repeat(n));
    assert_eq!(code_of(&pool, &padding((1 << 20) - 100)).await, None);
    assert_eq!(code_of(&pool, &padding(1 << 20)).await, Some(TOO_BIG));
    // A chain of operators: 150 deep passes, 300 does not.
    let chain = |n: usize| format!("SELECT {}1", "1+".repeat(n));
    assert_eq!(code_of(&pool, &chain(150)).await, None);
    assert_eq!(code_of(&pool, &chain(300)).await, Some(ERROR));
    // The same pool went on working after each failure.
    assert_eq!(
        rows(&pool, "SELECT count(*) FROM customers").await,
        serde_json::json!([[3]])
    );
}

#[tokio::test]
async fn a_long_like_pattern_is_refused_and_a_short_one_is_not() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    for (length, wanted) in [(100, None), (4_096, None), (4_097, Some(ERROR))] {
        let mut conn = pool.acquire().await.unwrap();
        let attempt = sqlx::query("SELECT 'a' LIKE ?")
            .bind("a".repeat(length))
            .execute(&mut *conn)
            .await;
        let code = attempt
            .err()
            .map(|error| session::result_code(&error).unwrap_or(-1));
        assert_eq!(code, wanted, "{length}");
    }
}

#[tokio::test]
async fn a_refused_statement_is_logged_by_its_code_and_nothing_of_it() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    let log = capture_all_threads();
    let sql = format!(
        "ATTACH '{}' AS authlog_secret_name /* AUTHLOG_MARKER */",
        files.other.display()
    );
    let error = read_sql(&pool, &sql).await.unwrap_err();
    assert_eq!(error, EngineError::QueryFailed);
    let text = log.text();
    assert!(text.contains("result_code=23"), "{text}");
    for secret in ["AUTHLOG_MARKER", "authlog_secret_name", "other.db"] {
        assert!(!text.contains(secret), "{secret}: {text}");
    }
}

#[test]
fn only_a_read_is_allowed_and_every_other_action_is_refused() {
    let allowed = [
        ffi::SQLITE_SELECT,
        ffi::SQLITE_READ,
        ffi::SQLITE_FUNCTION,
        ffi::SQLITE_RECURSIVE,
    ];
    // Every action SQLite defines, and some it does not, as a later version
    // may add them: with names that would pass if the action were allowed.
    for action in -2..=64 {
        let verdict = allows(action, Some("orders"), Some("count"));
        assert_eq!(verdict, allowed.contains(&action), "action {action}");
    }
    for action in [
        ffi::SQLITE_CREATE_TABLE,
        ffi::SQLITE_CREATE_TEMP_TABLE,
        ffi::SQLITE_CREATE_VIEW,
        ffi::SQLITE_CREATE_VTABLE,
        ffi::SQLITE_DELETE,
        ffi::SQLITE_INSERT,
        ffi::SQLITE_UPDATE,
        ffi::SQLITE_DROP_TABLE,
        ffi::SQLITE_ALTER_TABLE,
        ffi::SQLITE_REINDEX,
        ffi::SQLITE_ANALYZE,
        ffi::SQLITE_TRANSACTION,
        ffi::SQLITE_SAVEPOINT,
        ffi::SQLITE_ATTACH,
        ffi::SQLITE_DETACH,
        ffi::SQLITE_COPY,
        i32::MAX,
        i32::MIN,
    ] {
        assert!(!allows(action, Some("orders"), Some("count")), "{action}");
    }
}

#[test]
fn a_function_is_judged_as_the_guard_judges_it() {
    for name in [
        "load_extension",
        "LOAD_EXTENSION",
        "fts3_tokenizer",
        "readfile",
        "writefile",
        "edit",
        "zipfile",
        "zeroblob",
        "randomblob",
        "sqlite_version",
        "pragma_database_list",
        "changes",
    ] {
        assert!(!allows(ffi::SQLITE_FUNCTION, None, Some(name)), "{name}");
        assert!(dialect::is_forbidden_function(name), "{name}");
    }
    for name in [
        "count",
        "json_extract",
        "strftime",
        "like",
        "->>",
        "row_number",
        "match",
    ] {
        assert!(allows(ffi::SQLITE_FUNCTION, None, Some(name)), "{name}");
    }
}

#[test]
fn a_table_is_refused_when_it_describes_the_file_or_the_session() {
    for table in [
        "dbstat",
        "DBSTAT",
        "pragma_database_list",
        "PRAGMA_table_info",
        "pragma_query_only",
        "pragma_data_version",
    ] {
        assert!(!allows(ffi::SQLITE_READ, Some(table), Some("")), "{table}");
    }
    for table in [
        "orders",
        "sqlite",
        "my_sqlite_notes",
        "dbstats",
        "pragmas",
        // SQLite's own, which it reads through the authorizer too.
        "sqlite_master",
        "SQLITE_SCHEMA",
        "sqlite_stat1",
        "sqlite_sequence",
        // The catalog's.
        "pragma_table_xinfo",
        "PRAGMA_FOREIGN_KEY_LIST",
    ] {
        assert!(allows(ffi::SQLITE_READ, Some(table), Some("")), "{table}");
    }
}

#[test]
fn a_pragma_is_refused_but_the_catalogs_two_and_the_one_fts5_reads() {
    for pragma in ["table_xinfo", "FOREIGN_KEY_LIST", "data_version"] {
        assert!(allows(ffi::SQLITE_PRAGMA, Some(pragma), None), "{pragma}");
    }
    for pragma in [
        "table_info",
        "query_only",
        "journal_mode",
        "database_list",
        "hard_heap_limit",
        "schema_version",
        "",
    ] {
        assert!(!allows(ffi::SQLITE_PRAGMA, Some(pragma), None), "{pragma}");
    }
}

#[test]
fn a_name_that_cannot_be_read_is_refused() {
    // The names are missing or not UTF-8: nothing on a list matches them.
    assert!(!allows(ffi::SQLITE_FUNCTION, None, None));
    assert!(!allows(ffi::SQLITE_READ, None, None));
    assert!(!allows(ffi::SQLITE_PRAGMA, None, None));
    let not_utf8 = [0xff_u8, 0xfe, 0];
    let ask = |action, first: *const c_char, second: *const c_char| {
        // SAFETY: the pointers are NULL or the NUL-terminated array above,
        // which outlives the call; the other arguments are ignored.
        unsafe {
            authorize(
                ptr::null_mut(),
                action,
                first,
                second,
                ptr::null(),
                ptr::null(),
            )
        }
    };
    let bad: *const c_char = not_utf8.as_ptr().cast();
    assert_eq!(
        ask(ffi::SQLITE_FUNCTION, ptr::null(), bad),
        ffi::SQLITE_DENY
    );
    assert_eq!(ask(ffi::SQLITE_READ, bad, ptr::null()), ffi::SQLITE_DENY);
    assert_eq!(
        ask(ffi::SQLITE_FUNCTION, ptr::null(), ptr::null()),
        ffi::SQLITE_DENY
    );
    let count = c"count";
    assert_eq!(
        ask(ffi::SQLITE_FUNCTION, ptr::null(), count.as_ptr()),
        ffi::SQLITE_OK
    );
}
