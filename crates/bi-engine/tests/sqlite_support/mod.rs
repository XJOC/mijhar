//! What the SQLite tests share: a folder of files made once for the whole test
//! binary, the environment variables that name them, and the helpers that run
//! a query as the server does.
//!
//! The variables are set once, by the first test to ask, before any test
//! touches SQLite, because the environment is shared by every thread of the
//! process. Each test file is its own binary, so each makes its own folder.
// Each test file uses a part of this module, so the rest looks unused to it.
#![allow(dead_code)]

use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::Duration;

use bi_engine::executor::{Execution, Format, Query, execute};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{Connection, ProjectSource, SourceKind, Sources};
use serde_json::Value;
use sqlx::Connection as _;
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};

/// The variable that holds the URL of each file.
pub const SALES: &str = "MIJHAR_SQLITE_TEST_SALES";
pub const OTHER: &str = "MIJHAR_SQLITE_TEST_OTHER";
pub const LINK: &str = "MIJHAR_SQLITE_TEST_LINK";
pub const MISSING: &str = "MIJHAR_SQLITE_TEST_MISSING";
pub const FOLDER: &str = "MIJHAR_SQLITE_TEST_FOLDER";
pub const PIPE: &str = "MIJHAR_SQLITE_TEST_PIPE";
pub const RELATIVE: &str = "MIJHAR_SQLITE_TEST_RELATIVE";
pub const WITH_OPTIONS: &str = "MIJHAR_SQLITE_TEST_WITH_OPTIONS";
pub const NOT_SQLITE: &str = "MIJHAR_SQLITE_TEST_NOT_SQLITE";
pub const UNSET: &str = "MIJHAR_SQLITE_TEST_NEVER_SET";
/// Files a test makes for itself, in the folder; the variables are set with the
/// others so that no test changes the environment later.
pub const NOT_A_DATABASE: &str = "MIJHAR_SQLITE_TEST_NOT_A_DATABASE";
pub const SWAP: &str = "MIJHAR_SQLITE_TEST_SWAP";
pub const LOCKED: &str = "MIJHAR_SQLITE_TEST_LOCKED";
pub const REPLACED: &str = "MIJHAR_SQLITE_TEST_REPLACED";

const SALES_SCHEMA: &str = r#"
CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT
);
INSERT INTO customers VALUES
  (1, 'Ahmad', 'Riyadh'), (2, 'ليلى', 'Jeddah'), (3, '100%_sure!', 'Dammam');

CREATE TABLE orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers (id),
  total REAL,
  status TEXT,
  created_at DATETIME,
  shipped DATE,
  paid BOOLEAN
);
INSERT INTO orders (customer_id, total, status, created_at, shipped, paid) VALUES
  (1, 120.5, 'paid', '2024-01-05 10:00:00', '2024-01-06', 1),
  (1, 80, 'open', '2024-01-20 11:30:00', NULL, 0),
  (2, 300.25, 'paid', '2024-02-01 09:15:00', '2024-02-03', 1),
  (2, 15, 'void', '2024-02-10 17:45:00', NULL, 0),
  (3, 99.99, 'open', '2024-03-01 08:00:00', NULL, 0),
  (3, 1000, 'paid', '2024-03-15 23:59:59', '2024-03-16', 1);

-- A key that names a table and not its column, and one written in other letter case.
CREATE TABLE notes (id INTEGER PRIMARY KEY, order_id INTEGER REFERENCES orders, body TEXT);
CREATE TABLE tags (id INTEGER PRIMARY KEY, customer_id INTEGER REFERENCES Customers (ID));
CREATE VIEW big_orders AS SELECT id, total FROM orders WHERE total > 100;
-- A function this library lacks, as a file made by another program may use.
CREATE VIEW unreadable_view AS SELECT no_such_function(id) AS x FROM customers;
CREATE VIEW unsafe_view AS SELECT load_extension('nope') AS x;
CREATE TABLE "weird ""name""" ("col ""q""" TEXT, "select" INTEGER, PRIMARY KEY ("select"));
INSERT INTO "weird ""name""" VALUES ('x', 1);

CREATE TABLE types (
  id INTEGER PRIMARY KEY,
  c_int INTEGER,
  c_real REAL,
  c_text TEXT,
  c_blob BLOB,
  c_null TEXT,
  c_date DATE,
  c_datetime DATETIME,
  c_ts TIMESTAMP,
  c_bool BOOLEAN,
  c_tiny tinyint(1),
  c_any,
  c_dec NUMERIC(10, 2),
  c_sized datetime(3)
);
INSERT INTO types VALUES
  (1, -9223372036854775807, 3.5, 'مرحبا بالعالم', x'00deadbeef', NULL, '2024-02-29',
   '2024-05-06 07:08:09', '2024-05-06T07:08:09.5', 1, 1, 'free', 12.5, '2024-05-06 07:08:09'),
  (2, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (3, 9223372036854775807, 9e999, CAST(x'ff61' AS TEXT), x'', 'x', 'not a date',
   '2024-05-06T07:08:09Z', '2024-02-30 07:08:09', 2, 0, 7, 0.1, '2024-05-06 07:08:09'),
  (4, 9007199254740993, -9e999, '', x'ff', NULL, '2024-05-06 07:08:09', '2024-05-06T07:08', NULL, 0, 5, x'0a', 1, NULL);

-- A blob whose hex is twice what an output of the default size can hold.
CREATE TABLE blobs (id INTEGER PRIMARY KEY, b BLOB);
INSERT INTO blobs VALUES (1, zeroblob(3000000)), (2, x'01');

CREATE TABLE numbers (n INTEGER PRIMARY KEY);
WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c WHERE n < 100000)
  INSERT INTO numbers SELECT n FROM c;
"#;

const OTHER_SCHEMA: &str = "CREATE TABLE secret (x TEXT); INSERT INTO secret VALUES ('hidden');";

/// The heap limit is one for the whole process, so a test that fills it would
/// make an innocent one beside it fail: the tests that fill it take turns.
pub static HEAVY: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

pub struct Fixtures {
    pub dir: PathBuf,
    pub sales: PathBuf,
    pub other: PathBuf,
}

/// Makes the files and sets the variables, once. Every test calls it first.
pub fn fixtures() -> &'static Fixtures {
    static FIXTURES: OnceLock<Fixtures> = OnceLock::new();
    FIXTURES.get_or_init(|| {
        let dir = PathBuf::from(env!("CARGO_TARGET_TMPDIR"))
            .join(format!("sqlite-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("the test folder");
        let sales = dir.join("sales.db");
        let other = dir.join("other.db");
        // SQLite's own thread and a runtime of this thread's making: the
        // test that got here is already inside a runtime of its own.
        let (a, b) = (sales.clone(), other.clone());
        std::thread::spawn(move || {
            tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .expect("a runtime")
                .block_on(async {
                    make(&a, SALES_SCHEMA).await;
                    make(&b, OTHER_SCHEMA).await;
                });
        })
        .join()
        .expect("the files are made");

        let text = dir.join("text.db");
        std::fs::write(&text, b"s3cret file text, not a database at all\n").expect("a text file");
        let link = dir.join("link.db");
        std::os::unix::fs::symlink(&sales, &link).expect("a link");
        let pipe = dir.join("pipe.db");
        let made = std::process::Command::new("mkfifo").arg(&pipe).status();
        assert!(made.is_ok_and(|s| s.success()), "mkfifo");
        let url = |path: &Path| format!("sqlite://{}", path.display());
        // SAFETY: this runs once, inside `get_or_init`, before the test that
        // called it or any other has used the environment or SQLite, so no
        // other thread reads the environment meanwhile.
        unsafe {
            std::env::set_var(SALES, url(&sales));
            std::env::set_var(OTHER, url(&other));
            std::env::set_var(LINK, url(&link));
            std::env::set_var(MISSING, url(&dir.join("missing.db")));
            std::env::set_var(FOLDER, url(&dir));
            std::env::set_var(PIPE, url(&pipe));
            std::env::set_var(RELATIVE, "sqlite://sales.db");
            std::env::set_var(WITH_OPTIONS, format!("{}?mode=rwc", url(&sales)));
            std::env::set_var(NOT_SQLITE, "mysql://reader:s3cret@db.example.com/sales");
            std::env::set_var(NOT_A_DATABASE, url(&text));
            std::env::set_var(SWAP, url(&dir.join("swap").join("swap.db")));
            std::env::set_var(LOCKED, url(&dir.join("locked.db")));
            std::env::set_var(REPLACED, url(&dir.join("replaced.db")));
        }
        Fixtures { dir, sales, other }
    })
}

async fn make(path: &Path, schema: &'static str) {
    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true);
    let mut conn = SqliteConnection::connect_with(&options)
        .await
        .expect("a new file");
    sqlx::raw_sql(schema)
        .execute(&mut conn)
        .await
        .expect("the schema");
    conn.close().await.expect("closed");
}

pub fn project(id: i64, key: &str) -> ProjectSource {
    // The variables must exist before a project can name one.
    fixtures();
    ProjectSource {
        id,
        kind: SourceKind::Sqlite,
        connection: Connection::EnvUrl(key.to_owned()),
        db_name: "main".to_owned(),
        max_connections: 2,
        limits: Limits {
            max_rows: 5000,
            max_bytes: 1 << 20,
        },
        query_timeout: Duration::from_secs(10),
    }
}

pub fn sales(id: i64) -> ProjectSource {
    project(id, SALES)
}

pub async fn run_in(
    sources: &Sources,
    project: &ProjectSource,
    sql: &str,
    format: Format,
) -> Execution {
    let query = Query {
        sql,
        vars: &[],
        format,
    };
    execute(sources, &QueryLimiter::new(4), project, &query).await
}

pub async fn run(sql: &str, format: Format) -> Execution {
    run_in(&Sources::new(), &sales(1), sql, format).await
}

pub fn body(execution: &Execution) -> String {
    let bytes = execution
        .output
        .as_ref()
        .map(|output| output.chunks.concat())
        .unwrap_or_default();
    String::from_utf8_lossy(&bytes).into_owned()
}

pub fn json_of(execution: &Execution) -> Value {
    assert_eq!(
        execution.status,
        bi_engine::executor::Status::Ok,
        "{:?}",
        execution.error
    );
    // Null on a body that is not JSON, so the caller's assertion reports it.
    serde_json::from_str(&body(execution)).unwrap_or(Value::Null)
}

/// Size, modification time and bytes of a file: what must not change.
pub fn snapshot(path: &Path) -> (u64, std::time::SystemTime, Vec<u8>) {
    let meta = std::fs::metadata(path).expect("metadata");
    (
        meta.len(),
        meta.modified().expect("modified"),
        std::fs::read(path).expect("bytes"),
    )
}

/// The names in a folder, sorted: nothing may be added beside the files.
pub fn names(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .expect("a folder")
        .map(|entry| {
            entry
                .expect("an entry")
                .file_name()
                .to_string_lossy()
                .into_owned()
        })
        .collect();
    names.sort();
    names
}
