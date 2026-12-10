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

/// The `rows` of a query that must run, as the JSON text the engine wrote.
async fn rows(pool: &SqlitePool, sql: &str) -> String {
    let fetched = read_sql(pool, sql)
        .await
        .unwrap_or_else(|error| panic!("{sql}: {error:?}"));
    let body = String::from_utf8(fetched.output.chunks.concat()).unwrap();
    let (_, rest) = body.split_once("\"rows\":").unwrap();
    rest.rsplit_once(",\"truncated\"").unwrap().0.to_owned()
}

async fn assert_refused(pool: &SqlitePool, statements: &[&str]) {
    for sql in statements {
        assert_eq!(code_of(pool, sql).await, Some(AUTH), "{sql}");
    }
}

mod limits;
mod policy;
mod reading;
mod refusals;
