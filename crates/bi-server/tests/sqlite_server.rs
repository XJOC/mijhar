//! A SQLite project through the real server, over real sockets: what an
//! administrator and a visitor meet once a file is a project. The server is
//! the compiled binary, given the file's URL in its own environment, as an
//! operator would give it.
//!
//! No Docker: the project database is a file made here.

use std::error::Error;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::channel;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use bi_store::repos::{sessions, users};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::Connection as _;
use sqlx::SqlitePool;
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};
use sqlx::types::chrono::Utc;
use tempfile::TempDir;

type R<T> = Result<T, Box<dyn Error>>;

/// The server's `PUBLIC_URL`, so its `Origin` check lets these requests in.
const ORIGIN: &str = "http://localhost:8080";
/// The variable that holds the file's URL, in the server's environment.
const URL_KEY: &str = "SQLITE_E2E_URL";

const SCHEMA: &str = "
CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, city TEXT);
INSERT INTO customers VALUES (1, 'Ahmad', 'Riyadh'), (2, 'ليلى', 'Jeddah'), (3, 'Omar', 'Riyadh');
CREATE TABLE orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers (id),
  total REAL, status TEXT, created_at DATETIME, paid BOOLEAN
);
INSERT INTO orders (customer_id, total, status, created_at, paid) VALUES
  (1, 120.5, 'paid', '2024-01-05 10:00:00', 1), (1, 80, 'open', '2024-01-20 11:30:00', 0),
  (2, 300.25, 'paid', '2024-02-01 09:15:00', 1), (2, 15, 'void', '2024-02-10 17:45:00', 0),
  (3, 99.99, 'open', '2024-03-01 08:00:00', 0), (3, 1000, 'paid', '2024-03-15 23:59:59', 1);
";
const OTHER_SCHEMA: &str = "CREATE TABLE secret (x TEXT); INSERT INTO secret VALUES ('hidden');";

// --- the server --------------------------------------------------------

struct Server {
    child: Child,
    addr: SocketAddr,
    // The server's own database lives here, for as long as the server.
    _dir: TempDir,
    pool: SqlitePool,
    log: Arc<Mutex<String>>,
}

impl Drop for Server {
    fn drop(&mut self) {
        // A server that already stopped is what this wants.
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Server {
    /// Starts the binary with `extra` in its environment. A port that
    /// another process takes between the choice and the bind makes the
    /// server stop before it listens, and the start is tried again.
    async fn start(extra: &[(&str, String)]) -> R<Self> {
        let mut last = String::new();
        for _ in 0..3 {
            match Self::try_start(extra).await {
                Ok(server) => return Ok(server),
                Err(error) => last = error.to_string(),
            }
        }
        Err(format!("the server did not start: {last}").into())
    }

    async fn try_start(extra: &[(&str, String)]) -> R<Self> {
        let dir = tempfile::tempdir()?;
        let db = dir.path().join("mijhar.db");
        let addr = TcpListener::bind("127.0.0.1:0")?.local_addr()?;
        let mut command = Command::new(env!("CARGO_BIN_EXE_mijhar"));
        command
            .env("DATABASE_PATH", &db)
            .env("BIND_ADDR", addr.to_string())
            .env("PUBLIC_URL", ORIGIN)
            .env("NO_COLOR", "1");
        for (name, value) in extra {
            command.env(name, value);
        }
        let mut child = command
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?;
        let stdout = child.stdout.take().ok_or("no stdout")?;
        let log = Arc::new(Mutex::new(String::new()));
        let (found, listening) = channel();
        let sink = Arc::clone(&log);
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                if line.contains("listening") {
                    let _ = found.send(());
                }
                let mut text = sink.lock().unwrap_or_else(PoisonError::into_inner);
                text.push_str(&line);
                text.push('\n');
            }
        });
        listening.recv_timeout(Duration::from_secs(20))?;
        let pool = bi_store::db::open(&db).await?;
        Ok(Self {
            child,
            addr,
            _dir: dir,
            pool,
            log,
        })
    }

    fn log(&self) -> String {
        self.log
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    fn send(&self, method: &str, path: &str, headers: &[(&str, &str)], body: &str) -> R<Reply> {
        let mut request =
            format!("{method} {path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n");
        for (name, value) in headers {
            request.push_str(&format!("{name}: {value}\r\n"));
        }
        request.push_str(&format!("Content-Length: {}\r\n\r\n{body}", body.len()));
        let mut stream = TcpStream::connect(self.addr)?;
        stream.set_read_timeout(Some(Duration::from_secs(60)))?;
        stream.write_all(request.as_bytes())?;
        let mut raw = Vec::new();
        stream.read_to_end(&mut raw)?;
        Reply::parse(&raw)
    }

    /// An admin's session cookie, written to the database as a sign-in would.
    async fn admin(&self) -> R<String> {
        let user = users::create_admin(&self.pool, "admin@x.com", "Maker").await?;
        let id = "admin-session-0123456789abcdef";
        let expires = Utc::now().naive_utc() + Duration::from_secs(3600);
        sessions::create(&self.pool, &hex_sha256(id), user.id, expires).await?;
        Ok(format!("mijhar_session={id}"))
    }
}

/// What a person's browser sends: the cookie, and for a change the origin.
struct Admin<'a> {
    server: &'a Server,
    cookie: String,
}

impl Admin<'_> {
    fn get(&self, path: &str) -> R<Reply> {
        self.server.send(
            "GET",
            &format!("/api/v1{path}"),
            &[("Cookie", &self.cookie)],
            "",
        )
    }

    fn post(&self, path: &str, body: &Value) -> R<Reply> {
        self.change("POST", path, body)
    }

    fn change(&self, method: &str, path: &str, body: &Value) -> R<Reply> {
        self.server.send(
            method,
            &format!("/api/v1{path}"),
            &[
                ("Cookie", &self.cookie),
                ("Origin", ORIGIN),
                ("Content-Type", "application/json"),
            ],
            &body.to_string(),
        )
    }

    /// Creates something and returns its id.
    fn make(&self, path: &str, body: &Value) -> R<i64> {
        let made = self.post(path, body)?;
        assert_eq!(made.status, 201, "{path}: {}", made.text());
        Ok(made.json()?["id"].as_i64().ok_or("no id")?)
    }
}

fn hex_sha256(text: &str) -> String {
    Sha256::digest(text.as_bytes())
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

// --- what comes back ---------------------------------------------------

struct Reply {
    status: u16,
    body: Vec<u8>,
}

impl Reply {
    fn parse(raw: &[u8]) -> R<Self> {
        let split = raw
            .windows(4)
            .position(|window| window == b"\r\n\r\n")
            .ok_or("no end of headers")?;
        let head = String::from_utf8_lossy(&raw[..split]).into_owned();
        let mut lines = head.lines();
        let status = lines
            .next()
            .and_then(|line| line.split(' ').nth(1))
            .ok_or("no status")?
            .parse()?;
        let headers: Vec<(String, String)> = lines
            .filter_map(|line| line.split_once(':'))
            .map(|(name, value)| (name.trim().to_ascii_lowercase(), value.trim().to_owned()))
            .collect();
        let rest = &raw[split + 4..];
        let chunked = headers
            .iter()
            .any(|(name, value)| name == "transfer-encoding" && value.contains("chunked"));
        let body = if chunked {
            dechunk(rest)?
        } else {
            rest.to_vec()
        };
        Ok(Self { status, body })
    }

    fn text(&self) -> String {
        String::from_utf8_lossy(&self.body).into_owned()
    }

    fn json(&self) -> R<Value> {
        Ok(serde_json::from_slice(&self.body)?)
    }

    /// The rows of a card run or a page, which the first column names.
    fn first_column(&self) -> R<Vec<Value>> {
        let rows = self.json()?["rows"].clone();
        Ok(rows
            .as_array()
            .ok_or("no rows")?
            .iter()
            .map(|row| row[0].clone())
            .collect())
    }
}

fn dechunk(mut rest: &[u8]) -> R<Vec<u8>> {
    let mut body = Vec::new();
    loop {
        let end = rest
            .windows(2)
            .position(|pair| pair == b"\r\n")
            .ok_or("bad chunk")?;
        let size = usize::from_str_radix(String::from_utf8_lossy(&rest[..end]).trim(), 16)?;
        rest = &rest[end + 2..];
        if size == 0 {
            return Ok(body);
        }
        body.extend_from_slice(rest.get(..size).ok_or("short chunk")?);
        rest = rest.get(size + 2..).ok_or("short chunk")?;
    }
}

// --- what is seeded ----------------------------------------------------

async fn make_file(path: &Path, schema: &str) -> R<()> {
    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true);
    let mut conn = SqliteConnection::connect_with(&options).await?;
    sqlx::raw_sql(sqlx::AssertSqlSafe(schema.to_owned()))
        .execute(&mut conn)
        .await?;
    conn.close().await?;
    Ok(())
}

/// A folder, a database of kind SQLite on `file`, and a dashboard in it with
/// one filter of each kind. Returns their ids.
struct World {
    project: i64,
    dashboard: i64,
}

fn url_of(path: &Path) -> String {
    format!("sqlite://{}", path.display())
}

fn project_body(slug: &str) -> Value {
    json!({
        "name": "Lite", "slug": slug, "kind": "sqlite", "env_url_key": URL_KEY,
        "connection": null, "db_name": "main", "max_connections": 2, "max_rows": 5000,
        "max_bytes": 8_388_608, "query_timeout_ms": 10_000, "is_active": true
    })
}

fn widget_body(dashboard: i64, project: i64, title: &str, sql: &str) -> Value {
    json!({
        "dashboard_id": dashboard, "project_id": project, "title": title,
        "chart_type": "table", "sql_query": sql,
        "visual_config": { "x": null, "y": [] }, "position": 0, "width": 2, "height": 2
    })
}

fn seed(admin: &Admin<'_>) -> R<World> {
    let project = admin.make("/admin/projects", &project_body("lite"))?;
    let folder = admin.make(
        "/admin/folders",
        &json!({ "parent_id": null, "name": "lite", "sort_order": 0 }),
    )?;
    let dashboard = admin.make(
        "/admin/dashboards",
        &json!({
            "folder_id": folder, "title": "Lite", "description": "",
            "filters": [
                { "name": "min", "label": "Minimum", "kind": "number", "multiple": false,
                  "allowed_values": [] },
                { "name": "status", "label": "Status", "kind": "text", "multiple": true,
                  "allowed_values": [],
                  "values_query": { "project_id": project,
                                    "sql": "SELECT DISTINCT status FROM orders ORDER BY status" } },
                { "name": "from", "label": "From", "kind": "date", "multiple": false,
                  "allowed_values": [] }
            ]
        }),
    )?;
    Ok(World { project, dashboard })
}

/// The server, and the two files it can open. The server stops first.
struct Lab {
    server: Server,
    _files: TempDir,
    sales: PathBuf,
    other: PathBuf,
}

impl Lab {
    async fn start(extra: &[(&str, String)]) -> R<Self> {
        let files = tempfile::tempdir()?;
        let sales = files.path().join("sales.db");
        let other = files.path().join("other.db");
        make_file(&sales, SCHEMA).await?;
        make_file(&other, OTHER_SCHEMA).await?;
        let mut env = vec![(URL_KEY, url_of(&sales))];
        env.extend(extra.iter().map(|(name, value)| (*name, value.clone())));
        let server = Server::start(&env).await?;
        Ok(Self {
            server,
            _files: files,
            sales,
            other,
        })
    }

    async fn admin(&self) -> R<Admin<'_>> {
        let cookie = self.server.admin().await?;
        Ok(Admin {
            server: &self.server,
            cookie,
        })
    }
}

/// What must not change while the server is asked for everything.
fn untouched(path: &Path) -> R<(u64, Vec<u8>)> {
    Ok((std::fs::metadata(path)?.len(), std::fs::read(path)?))
}

#[tokio::test]
async fn a_sqlite_project_runs_cards_filters_and_exports() -> R<()> {
    let lab = Lab::start(&[]).await?;
    let admin = lab.admin().await?;
    let before = (untouched(&lab.sales)?, untouched(&lab.other)?);
    let World { project, dashboard } = seed(&admin)?;

    // The test button.
    let tested = admin.post(&format!("/admin/projects/{project}/test"), &json!({}))?;
    assert_eq!(
        (tested.status, tested.json()?),
        (200, json!({ "ok": true }))
    );

    // A card with an optional block for each filter.
    let sql = "SELECT id, customer_id, total, status, created_at, paid FROM orders WHERE 1 = 1 \
               [[AND total >= {{min}}]] [[AND status IN ({{status}})]] [[AND created_at >= {{from}}]] \
               ORDER BY id";
    let card = admin.make(
        "/admin/widgets",
        &widget_body(dashboard, project, "orders", sql),
    )?;
    let run = |filters: Value| {
        admin.post(
            &format!("/widgets/{card}/run"),
            &json!({ "filters": filters }),
        )
    };
    let all = run(json!({}))?;
    assert_eq!(all.status, 200, "{}", all.text());
    assert_eq!(all.first_column()?, [1, 2, 3, 4, 5, 6].map(Value::from));
    let body = all.json()?;
    assert_eq!(body["columns"][3], "status");
    // A stored date is a date, a 0 or 1 under BOOLEAN a boolean.
    assert_eq!(body["rows"][0][4], "2024-01-05T10:00:00");
    assert_eq!(body["rows"][0][5], true);
    assert_eq!(body["truncated"], false);

    let some = run(json!({ "min": ["100"], "status": ["paid", "open"], "from": ["2024-01-10"] }))?;
    assert_eq!(some.first_column()?, [3, 6].map(Value::from));

    // The same card as a file, as Excel, and as the rows behind a click.
    let csv = admin.post(
        &format!("/widgets/{card}/export.csv"),
        &json!({ "filters": {} }),
    )?;
    assert_eq!(csv.status, 200);
    assert!(csv.text().contains("2024-01-05 10:00:00"), "{}", csv.text());
    let xlsx = admin.post(
        &format!("/widgets/{card}/export.xlsx"),
        &json!({ "filters": {} }),
    )?;
    assert_eq!(xlsx.status, 200);
    assert!(xlsx.body.starts_with(b"PK"));

    // The values of a filter come from a query on the same file.
    let values = admin.get(&format!("/dashboards/{dashboard}/filters/status/values"))?;
    assert_eq!(values.status, 200, "{}", values.text());
    assert_eq!(
        values.first_column()?,
        ["open", "paid", "void"].map(Value::from)
    );

    // Nothing the server did touched the files.
    assert!(before == (untouched(&lab.sales)?, untouched(&lab.other)?));
    Ok(())
}

/// The result of a saved question and of the editor's query, as each file.
#[tokio::test]
async fn a_questions_result_and_the_editors_are_taken_as_files() -> R<()> {
    let lab = Lab::start(&[]).await?;
    let admin = lab.admin().await?;
    let World { project, .. } = seed(&admin)?;
    let folder = admin.make(
        "/admin/folders",
        &json!({ "parent_id": null, "name": "questions", "sort_order": 1 }),
    )?;
    let sql = "SELECT id, status, '=1+1' AS note FROM orders WHERE 1 = 1 \
               [[AND total >= {{min}}]] ORDER BY id";
    let filters = json!([{ "name": "min", "label": "Minimum", "kind": "number",
                           "multiple": false, "allowed_values": [] }]);
    let question = admin.make(
        "/admin/questions",
        &json!({
            "folder_id": folder, "title": "طلبات/2024", "chart_type": "table",
            "project_id": project, "sql_query": sql,
            "visual_config": { "x": null, "y": [] }, "filters": filters
        }),
    )?;
    let saved = json!({ "filters": { "min": ["200"] } });
    let edited = json!({ "sql": sql, "filters": filters, "values": { "min": ["200"] } });
    let sources = [
        (format!("/questions/{question}/export"), saved),
        (format!("/projects/{project}/preview-sql/export"), edited),
    ];
    for (path, body) in &sources {
        let csv = admin.post(&format!("{path}.csv"), body)?;
        assert_eq!(
            (csv.status, csv.text().as_str()),
            (
                200,
                "\u{feff}id,status,note\r\n3,paid,'=1+1\r\n6,paid,'=1+1\r\n"
            ),
            "{path}"
        );
        let file = admin.post(&format!("{path}.json"), body)?;
        assert_eq!(file.status, 200, "{path}");
        assert_eq!(
            file.json()?,
            json!({ "columns": ["id", "status", "note"],
                    "rows": [[3, "paid", "=1+1"], [6, "paid", "=1+1"]],
                    "truncated": false })
        );
        let xlsx = admin.post(&format!("{path}.xlsx"), body)?;
        assert_eq!(xlsx.status, 200, "{path}");
        assert!(xlsx.body.starts_with(b"PK"), "{path}");
    }
    let refused = admin.post(
        &format!("/projects/{project}/preview-sql/export.csv"),
        &json!({ "sql": "DELETE FROM orders", "filters": [], "values": {} }),
    )?;
    assert_eq!(code_of(&refused), "sql_not_select");
    Ok(())
}

#[tokio::test]
async fn a_sqlite_project_is_browsed_in_the_table_explorer() -> R<()> {
    let lab = Lab::start(&[]).await?;
    let admin = lab.admin().await?;
    let before = (untouched(&lab.sales)?, untouched(&lab.other)?);
    let World { project, .. } = seed(&admin)?;

    // The catalog, a page, a sort, a search, a jump and an export.
    let schema = admin.get(&format!("/projects/{project}/schema"))?;
    assert_eq!(schema.status, 200, "{}", schema.text());
    let tables: Vec<String> = schema.json()?["tables"]
        .as_array()
        .ok_or("no tables")?
        .iter()
        .filter_map(|t| t["name"].as_str().map(str::to_owned))
        .collect();
    assert_eq!(tables, ["customers", "orders"]);
    let rows = |query: &str| admin.get(&format!("/projects/{project}/tables/orders/rows?{query}"));
    assert_eq!(
        rows("page=1&per_page=4")?.first_column()?,
        [1, 2, 3, 4].map(Value::from)
    );
    assert_eq!(
        rows("page=1&per_page=4&sort_by=total&sort_dir=desc")?.first_column()?,
        [6, 3, 1, 5].map(Value::from)
    );
    assert_eq!(
        rows("page=1&per_page=4&search_col=status&search=OPE")?.first_column()?,
        [2, 5].map(Value::from)
    );
    assert_eq!(
        rows("page=1&per_page=4&filter_col=customer_id&filter_val=2")?.first_column()?,
        [3, 4].map(Value::from)
    );
    let export = admin.get(&format!("/projects/{project}/tables/orders/export.csv"))?;
    assert_eq!(export.status, 200);
    assert!(export.text().contains("Riyadh") || export.text().contains("2024-03-15"));

    // Nothing the server did touched the files.
    assert!(before == (untouched(&lab.sales)?, untouched(&lab.other)?));
    Ok(())
}

/// The code a failed request answers with.
fn code_of(reply: &Reply) -> String {
    reply
        .json()
        .ok()
        .and_then(|body| body["code"].as_str().map(str::to_owned))
        .unwrap_or_default()
}

#[tokio::test]
async fn what_the_guard_refuses_is_refused_for_every_person_and_the_file_stays_as_it_was() -> R<()>
{
    let lab = Lab::start(&[]).await?;
    let admin = lab.admin().await?;
    let before = (untouched(&lab.sales)?, untouched(&lab.other)?);
    let folder_before = names(lab.sales.parent().ok_or("no folder")?);
    let World { project, dashboard } = seed(&admin)?;
    let other = lab.other.display();
    let copy = lab.sales.parent().ok_or("no folder")?.join("copy.db");
    let refused = [
        format!("ATTACH DATABASE '{other}' AS o"),
        format!("SELECT * FROM orders; ATTACH '{other}' AS o"),
        "SELECT * FROM o.secret".to_owned(),
        format!("VACUUM INTO '{}'", copy.display()),
        "PRAGMA query_only = OFF".to_owned(),
        "SELECT file FROM pragma_database_list".to_owned(),
        "SELECT name FROM sqlite_master".to_owned(),
        "SELECT name FROM main.sqlite_schema".to_owned(),
        "SELECT * FROM dbstat".to_owned(),
        "SELECT load_extension('x')".to_owned(),
        "SELECT sqlite_version()".to_owned(),
        "SELECT zeroblob(1000000000)".to_owned(),
        "DELETE FROM orders".to_owned(),
        "CREATE TABLE t (a)".to_owned(),
        "SELECT 1\0; SELECT 2".to_owned(),
    ];
    for sql in &refused {
        let card = admin.make(
            "/admin/widgets",
            &widget_body(dashboard, project, "hostile", sql),
        )?;
        let run = admin.post(&format!("/widgets/{card}/run"), &json!({ "filters": {} }))?;
        assert_eq!(run.status, 422, "{sql:?}: {}", run.text());
        let code = code_of(&run);
        assert!(
            code.starts_with("sql_"),
            "{sql:?} answered {code:?}: {}",
            run.text()
        );
        // The refusal says nothing about the file or its path.
        assert!(!run.text().contains("sales.db"), "{}", run.text());
    }
    // Each one was logged as blocked, none as run.
    let blocked: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM query_logs WHERE status = 'blocked'")
            .fetch_one(&lab.server.pool)
            .await?;
    assert_eq!(usize::try_from(blocked)?, refused.len());
    let ok: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM query_logs WHERE status = 'ok'")
        .fetch_one(&lab.server.pool)
        .await?;
    assert_eq!(ok, 0);

    assert!(before == (untouched(&lab.sales)?, untouched(&lab.other)?));
    assert_eq!(names(lab.sales.parent().ok_or("no folder")?), folder_before);
    assert!(!copy.exists());
    Ok(())
}

fn names(dir: &Path) -> Vec<String> {
    let mut found: Vec<String> = std::fs::read_dir(dir)
        .map(|entries| {
            entries
                .filter_map(Result::ok)
                .map(|entry| entry.file_name().to_string_lossy().into_owned())
                .collect()
        })
        .unwrap_or_default();
    found.sort();
    found
}

#[tokio::test]
async fn a_value_that_wants_a_gigabyte_fails_its_query_and_the_server_goes_on() -> R<()> {
    let lab = Lab::start(&[]).await?;
    let admin = lab.admin().await?;
    let World { project, dashboard } = seed(&admin)?;
    let big = "SELECT length(printf('%.*c', 400000000, 'x')) AS n";
    let card = admin.make(
        "/admin/widgets",
        &widget_body(dashboard, project, "big", big),
    )?;
    let run = admin.post(&format!("/widgets/{card}/run"), &json!({ "filters": {} }))?;
    assert!(run.status >= 400, "{}", run.text());
    assert_eq!(code_of(&run), "query_failed");
    // The server's own database, which shares the memory limit, still answers,
    // and so does the project.
    let listed = admin.get("/admin/projects")?;
    assert_eq!(listed.status, 200);
    let small = admin.make(
        "/admin/widgets",
        &widget_body(dashboard, project, "small", "SELECT 1 AS n"),
    )?;
    let run = admin.post(&format!("/widgets/{small}/run"), &json!({ "filters": {} }))?;
    assert_eq!(run.status, 200, "{}", run.text());
    Ok(())
}

#[tokio::test]
async fn a_file_that_is_missing_or_a_folder_is_refused_without_naming_it() -> R<()> {
    let scratch = tempfile::tempdir()?;
    let text = scratch.path().join("text.db");
    std::fs::write(&text, "s3cret words, not a database\n")?;
    let cases = [
        (
            url_of(&scratch.path().join("missing.db")),
            "source_unavailable",
        ),
        (url_of(scratch.path()), "source_not_configured"),
        // SQLite finds out when the connection is made, before any query.
        (url_of(&text), "source_unavailable"),
        ("sqlite://sales.db".to_owned(), "source_not_configured"),
        (
            format!("{}?mode=rwc", url_of(&text)),
            "source_not_configured",
        ),
        (
            "mysql://reader:s3cret@db.example.com/sales".to_owned(),
            "source_not_configured",
        ),
    ];
    for (url, code) in cases {
        // The variable is read when a pool opens, so each case is a server of
        // its own with its own variable.
        let lab = Lab::start(&[(URL_KEY, url.clone())]).await?;
        let admin = lab.admin().await?;
        let World { project, .. } = seed(&admin)?;
        let tested = admin.post(&format!("/admin/projects/{project}/test"), &json!({}))?;
        assert!(tested.status >= 400, "{url}: {}", tested.text());
        assert_eq!(code_of(&tested), code, "{url}");
        let shown = tested.text();
        for secret in ["s3cret", "missing.db", "text.db", URL_KEY, "mode=rwc"] {
            assert!(!shown.contains(secret), "{url}: {shown}");
        }
        // Nor does the server's own log.
        let log = lab.server.log();
        for secret in ["s3cret", "missing.db", "text.db", "mode=rwc"] {
            assert!(!log.contains(secret), "{url}: {log}");
        }
        assert!(!scratch.path().join("missing.db").exists());
    }
    Ok(())
}

/// A mail server that takes every message and keeps it, enough for the
/// server's own client: no login, no TLS.
fn mail_server() -> R<(u16, Arc<Mutex<Vec<String>>>)> {
    let listener = TcpListener::bind("127.0.0.1:0")?;
    let port = listener.local_addr()?.port();
    let kept = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&kept);
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let sink = Arc::clone(&sink);
            std::thread::spawn(move || {
                let _ = talk(stream, &sink);
            });
        }
    });
    Ok((port, kept))
}

fn talk(stream: TcpStream, sink: &Mutex<Vec<String>>) -> R<()> {
    let mut writer = stream.try_clone()?;
    let mut reader = BufReader::new(stream);
    writer.write_all(b"220 fake ready\r\n")?;
    let mut line = String::new();
    loop {
        line.clear();
        if reader.read_line(&mut line)? == 0 {
            return Ok(());
        }
        let word = line.trim().to_ascii_uppercase();
        if word.starts_with("EHLO") || word.starts_with("HELO") {
            writer.write_all(b"250-fake\r\n250 8BITMIME\r\n")?;
        } else if word == "DATA" {
            writer.write_all(b"354 go on\r\n")?;
            let mut message = String::new();
            loop {
                line.clear();
                if reader.read_line(&mut line)? == 0 || line == ".\r\n" {
                    break;
                }
                message.push_str(&line);
            }
            sink.lock()
                .unwrap_or_else(PoisonError::into_inner)
                .push(message);
            writer.write_all(b"250 queued\r\n")?;
        } else if word == "QUIT" {
            writer.write_all(b"221 bye\r\n")?;
            return Ok(());
        } else {
            writer.write_all(b"250 ok\r\n")?;
        }
    }
}

#[tokio::test]
async fn a_click_on_a_bar_opens_the_rows_behind_it() -> R<()> {
    let lab = Lab::start(&[]).await?;
    let admin = lab.admin().await?;
    let World { project, dashboard } = seed(&admin)?;

    // The rows behind a bar: the card's rows source with one more condition.
    let mut bars = widget_body(
        dashboard,
        project,
        "by status",
        "SELECT status, COUNT(*) AS n FROM orders GROUP BY status",
    );
    bars["chart_type"] = json!("bar");
    bars["visual_config"] = json!({ "x": "status", "y": ["n"] });
    bars["rows_sql"] = json!("SELECT id, total, status FROM orders");
    let bars = admin.make("/admin/widgets", &bars)?;
    let rows = admin.post(
        &format!("/widgets/{bars}/rows"),
        &json!({ "filters": {}, "by": { "column": "status", "value": "paid" } }),
    )?;
    assert_eq!(rows.status, 200, "{}", rows.text());
    assert_eq!(rows.first_column()?, [1, 3, 6].map(Value::from));
    let hostile = admin.post(
        &format!("/widgets/{bars}/rows"),
        &json!({ "filters": {}, "by": { "column": "status\" OR 1=1 --", "value": "x" } }),
    )?;
    assert!(hostile.status >= 400, "{}", hostile.text());

    Ok(())
}

#[tokio::test]
async fn a_visitor_with_a_link_and_an_alert_read_the_file() -> R<()> {
    let (port, mail) = mail_server()?;
    let lab = Lab::start(&[
        ("SMTP_URL", format!("smtp://127.0.0.1:{port}")),
        ("REPORTS_FROM", "reports@example.com".to_owned()),
    ])
    .await?;
    let admin = lab.admin().await?;
    let World { project, dashboard } = seed(&admin)?;

    // A number on a card, for a visitor with a link and for an alert.
    let mut kpi = widget_body(
        dashboard,
        project,
        "big orders",
        "SELECT COUNT(*) AS n FROM orders WHERE total > 100",
    );
    kpi["chart_type"] = json!("kpi");
    kpi["visual_config"] = json!({ "x": null, "y": ["n"] });
    let kpi = admin.make("/admin/widgets", &kpi)?;
    let link = admin.post(
        &format!("/admin/dashboards/{dashboard}/public-links"),
        &json!({ "filters": {} }),
    )?;
    assert_eq!(link.status, 201, "{}", link.text());
    let token = link.json()?["token"].as_str().ok_or("no token")?.to_owned();
    let visit = lab.server.send(
        "POST",
        &format!("/api/v1/public/{token}/widgets/{kpi}/run"),
        &[("Origin", ORIGIN)],
        "",
    )?;
    assert_eq!(visit.status, 200, "{}", visit.text());
    assert_eq!(visit.first_column()?, [3].map(Value::from));

    // An alert that fires when the number is above 2, and the mail it sends.
    let ops = users::create_admin(&lab.server.pool, "ops@x.com", "Ops").await?;
    let made = admin.post(
        "/admin/alerts",
        &json!({
            "widget_id": kpi, "name": "Big orders", "value": {}, "op": "gt", "limit": "2",
            "filters": {}, "frequency": "hourly", "hour": null, "repeat": "once",
            "recipients": [ops.id]
        }),
    )?;
    assert_eq!(made.status, 201, "{}", made.text());
    let id = made.json()?["id"].as_i64().ok_or("no id")?;
    let checked = admin.post(&format!("/admin/alerts/{id}/check"), &json!({}))?;
    assert_eq!(checked.status, 200, "{}", checked.text());
    let alert = checked.json()?;
    assert_eq!(alert["last_value"], "3", "{alert}");
    assert_eq!(alert["last_error_code"], Value::Null, "{alert}");
    assert_eq!(alert["state"], "met", "{alert}");
    let sent = mail.lock().unwrap_or_else(PoisonError::into_inner).clone();
    assert_eq!(sent.len(), 1, "{sent:?}");
    assert!(sent[0].contains("ops@x.com"), "{}", sent[0]);
    Ok(())
}
