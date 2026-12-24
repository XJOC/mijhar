//! The rules of a public link (section 7, item 13), against a real server
//! process over real sockets: the cookie, the headers, the log and the
//! database are the ones a visitor and an admin would meet.
//!
//! A run that reads rows needs a project database. Without the `live-db`
//! feature the cards point at a variable that is never set, so a run answers
//! `source_not_configured` and the tests check what holds without rows; with
//! it (`just test-db`) they run on the MySQL that script starts and check the
//! rows as well.

use std::error::Error;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::sync_channel;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use bi_store::json_fields::{DashboardFilter, FilterKind, ValuesQuery, VisualConfig};
use bi_store::models::ChartType;
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::folders::{self, FolderInput};
use bi_store::repos::projects::{self, ConnectionInput, ProjectInput};
use bi_store::repos::widgets::{self, WidgetInput};
use bi_store::repos::{sessions, users};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::SqlitePool;
use sqlx::types::chrono::Utc;
use tempfile::TempDir;

type R<T> = Result<T, Box<dyn Error>>;

/// The server's `PUBLIC_URL`, so its `Origin` check lets these requests in.
const ORIGIN: &str = "http://localhost:8080";
const MARKER: &str = "MIJHAR_SQL_MARKER";
const LIVE: bool = cfg!(feature = "live-db");

// --- the server --------------------------------------------------------

struct Server {
    _process: ServerProcess,
    addr: SocketAddr,
    dir: TempDir,
    pool: SqlitePool,
    log: Arc<Mutex<String>>,
}

// Also stop the child if startup fails before the fixture is complete.
struct ServerProcess(Child);

impl Drop for ServerProcess {
    fn drop(&mut self) {
        // A server that already stopped is what this wants.
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

impl Server {
    async fn start() -> R<Self> {
        let dir = tempfile::tempdir()?;
        let db = dir.path().join("mijhar.db");
        let mut command = Command::new(env!("CARGO_BIN_EXE_mijhar"));
        command
            .env("DATABASE_PATH", &db)
            // Let the server reserve its own port without a gap between binds.
            .env("BIND_ADDR", "127.0.0.1:0")
            .env("PUBLIC_URL", ORIGIN)
            .env("NO_COLOR", "1");
        if LIVE {
            // Every project needs a variable of its own, and all of them
            // name the one test database.
            let url = std::env::var("MIJHAR_TEST_URL")?;
            for slug in PROJECT_SLUGS {
                command.env(connection_key(slug), &url);
            }
        }
        let mut process = ServerProcess(
            command
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()?,
        );
        let stdout = process.0.stdout.take().ok_or("no stdout")?;
        let log = Arc::new(Mutex::new(String::new()));
        let (found, listening) = sync_channel(1);
        let sink = Arc::clone(&log);
        // Reads to the end, so the server never blocks on a full pipe, and
        // keeps every line for the test that searches the log.
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                if let Some((_, addr)) = line.split_once("listening addr=") {
                    let _ = found.try_send(addr.parse::<SocketAddr>());
                }
                let mut text = sink.lock().unwrap_or_else(PoisonError::into_inner);
                text.push_str(&line);
                text.push('\n');
            }
        });
        let addr = listening.recv_timeout(Duration::from_secs(20))??;
        if !addr.ip().is_loopback() || addr.port() == 0 {
            return Err("expected the bound loopback address".into());
        }
        let pool = bi_store::db::open(&db).await?;
        Ok(Self {
            _process: process,
            addr,
            dir,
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

    fn get(&self, path: &str, headers: &[(&str, &str)]) -> R<Reply> {
        self.send("GET", path, headers, "")
    }

    /// A `POST` as the page sends it: with the server's own `Origin`.
    fn post(&self, path: &str, headers: &[(&str, &str)], body: &str) -> R<Reply> {
        let mut all = vec![("Origin", ORIGIN)];
        all.extend_from_slice(headers);
        self.send("POST", path, &all, body)
    }

    /// An admin's session cookie, written to the database as a sign-in would.
    async fn admin(&self) -> R<(i64, String)> {
        let user = users::create_admin(&self.pool, "admin@x.com", "Maker").await?;
        let id = "admin-session-0123456789abcdef";
        let expires = Utc::now().naive_utc() + Duration::from_secs(3600);
        sessions::create(&self.pool, &hex_sha256(id), user.id, expires).await?;
        Ok((user.id, format!("mijhar_session={id}")))
    }

    /// `POST /admin/dashboards/:id/public-links` as the admin; the reply.
    fn create_link(&self, cookie: &str, dashboard: i64, filters: &Value) -> R<Reply> {
        let path = format!("/api/v1/admin/dashboards/{dashboard}/public-links");
        let body = json!({ "filters": filters }).to_string();
        self.post(
            &path,
            &[("Cookie", cookie), ("Content-Type", "application/json")],
            &body,
        )
    }

    /// A link made through the admin route: its id and its token.
    fn link(&self, cookie: &str, dashboard: i64, filters: &Value) -> R<(i64, String)> {
        let made = self.create_link(cookie, dashboard, filters)?;
        assert_eq!(made.status, 201, "{}", made.text());
        let body = made.json()?;
        let token = body["token"].as_str().ok_or("no token")?.to_owned();
        Ok((body["id"].as_i64().ok_or("no id")?, token))
    }

    fn page(&self, token: &str) -> R<Reply> {
        self.get(&format!("/api/v1/public/{token}"), &[])
    }

    fn run(&self, token: &str, widget: i64) -> R<Reply> {
        self.post(
            &format!("/api/v1/public/{token}/widgets/{widget}/run"),
            &[],
            "",
        )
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
    headers: Vec<(String, String)>,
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
        Ok(Self {
            status,
            headers,
            body,
        })
    }

    fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(found, _)| found == name)
            .map(|(_, value)| value.as_str())
    }

    fn text(&self) -> String {
        String::from_utf8_lossy(&self.body).into_owned()
    }

    fn json(&self) -> R<Value> {
        Ok(serde_json::from_slice(&self.body)?)
    }

    /// What one answer must say to be the same as another: the status, the
    /// body and the three public headers. The date and the length are left
    /// out on purpose; they do not depend on the link.
    fn identity(&self) -> (u16, Vec<u8>, [Option<&str>; 3]) {
        (
            self.status,
            self.body.clone(),
            [
                self.header("referrer-policy"),
                self.header("x-robots-tag"),
                self.header("cache-control"),
            ],
        )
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

/// The projects a test creates. With `live-db` the server is given a
/// variable for each, all naming the test database; without it none, so a
/// run cannot reach a database.
const PROJECT_SLUGS: [&str; 3] = ["alpha", "beta", "slow"];

fn connection_key(slug: &str) -> String {
    format!("MIJHAR_PUBLIC_LINKS_{}_URL", slug.to_uppercase())
}

async fn project(pool: &SqlitePool, name: &str, slug: &str, timeout_ms: i64) -> R<i64> {
    let input = ProjectInput {
        name: name.to_owned(),
        slug: slug.to_owned(),
        kind: "mysql".to_owned(),
        connection: ConnectionInput::EnvUrl(connection_key(slug)),
        db_name: "mijhar_test".to_owned(),
        max_connections: 2,
        max_rows: 5000,
        max_bytes: 8_388_608,
        query_timeout_ms: timeout_ms,
        is_active: true,
    };
    Ok(projects::create(pool, &input).await?.id)
}

fn text_filter(name: &str, values_query: Option<ValuesQuery>) -> DashboardFilter {
    DashboardFilter {
        name: name.to_owned(),
        label: "City".to_owned(),
        kind: FilterKind::Text,
        multiple: true,
        allowed_values: Vec::new(),
        default_values: Vec::new(),
        values_query,
        range_to: None,
        depends_on: None,
    }
}

async fn dashboard(
    pool: &SqlitePool,
    folder: i64,
    title: &str,
    filters: Vec<DashboardFilter>,
) -> R<i64> {
    let input = DashboardInput {
        title: title.to_owned(),
        description: String::new(),
        filters,
    };
    Ok(dashboards::create(pool, folder, &input).await?.id)
}

/// A project named `name`, and the folder id.
async fn folder(pool: &SqlitePool, parent_id: Option<i64>, name: &str) -> R<i64> {
    let input = FolderInput {
        parent_id,
        name: name.to_owned(),
        sort_order: 0,
    };
    Ok(folders::create(pool, &input).await?.id)
}

/// A card on `database`; a text card names none.
fn card(database: i64, chart_type: ChartType, sql: &str) -> WidgetInput {
    WidgetInput {
        question_id: None,
        builder: None,
        tab_id: None,
        title: "Card".to_owned(),
        chart_type,
        sql_query: sql.to_owned(),
        body: None,
        visual_config: VisualConfig::default(),
        rows_sql: None,
        position: 0,
        width: 2,
        height: 2,
        project_id: (!chart_type.is_text()).then_some(database),
    }
}

async fn widget(pool: &SqlitePool, dashboard: i64, input: &WidgetInput) -> R<i64> {
    Ok(widgets::create(pool, dashboard, input).await?.id)
}

/// A dashboard with one SQL card per entry of `sqls`, in a project of its
/// own. Returns the dashboard and its cards, in order.
async fn board(pool: &SqlitePool, slug: &str, sqls: &[&str]) -> R<(i64, Vec<i64>)> {
    let project = project(pool, slug, slug, 10_000).await?;
    let folder = folder(pool, None, "Folder").await?;
    let dashboard = dashboard(pool, folder, "Board", Vec::new()).await?;
    let mut cards = Vec::new();
    for sql in sqls {
        cards.push(widget(pool, dashboard, &card(project, ChartType::Table, sql)).await?);
    }
    Ok((dashboard, cards))
}

fn key_names(value: &Value, found: &mut Vec<String>) {
    match value {
        Value::Object(map) => {
            for (key, inner) in map {
                found.push(key.clone());
                key_names(inner, found);
            }
        }
        Value::Array(items) => items.iter().for_each(|inner| key_names(inner, found)),
        _ => {}
    }
}

fn is_code_only(reply: &Reply, code: &str) -> R<()> {
    assert_eq!(reply.json()?, json!({ "code": code }), "{}", reply.text());
    assert!(!reply.text().contains(MARKER));
    Ok(())
}

// --- test 1 ------------------------------------------------------------

/// A dashboard whose every part that must stay private holds a marker: the
/// SQL of two cards, a rows source, the SQL of a filter's values, the names
/// of two projects and of the folder, and the name of the filter. Returns the
/// dashboard and its two cards.
async fn marked_board(pool: &SqlitePool) -> R<(i64, i64, i64)> {
    let alpha = project(pool, "MIJHAR_PROJECT_ALPHA", "alpha", 10_000).await?;
    let beta = project(pool, "MIJHAR_PROJECT_BETA", "beta", 10_000).await?;
    let root = folder(pool, None, "MIJHAR_PROJECT_ROOT").await?;
    let folder = folder(pool, Some(root), "MIJHAR_FOLDER_NAME").await?;
    let values = ValuesQuery {
        project_id: beta,
        sql: format!("SELECT 1 /* {MARKER} */"),
    };
    let mut city = text_filter("mijhar_var_city", Some(values));
    city.default_values = vec!["MIJHAR_INITIAL_CITY".into()];
    let filters = vec![city];
    let dashboard = dashboard(pool, folder, "Board", filters).await?;
    let mut with_rows = card(
        alpha,
        ChartType::Table,
        &format!("SELECT 1 AS n /* {MARKER} */"),
    );
    with_rows.rows_sql = Some(format!("SELECT 2 AS n /* {MARKER} rows */"));
    let first = widget(pool, dashboard, &with_rows).await?;
    let other = card(
        beta,
        ChartType::Table,
        &format!("SELECT 3 AS n /* {MARKER} */"),
    );
    let second = widget(pool, dashboard, &other).await?;
    Ok((dashboard, first, second))
}

#[tokio::test]
async fn the_page_and_the_runs_show_no_sql_no_project_and_no_filter_name() {
    let server = Server::start().await.unwrap();
    let (_, cookie) = server.admin().await.unwrap();
    let (dashboard, first, second) = marked_board(&server.pool).await.unwrap();

    let filters = json!({ "mijhar_var_city": ["Riyadh"] });
    let (_, token) = server.link(&cookie, dashboard, &filters).unwrap();
    let page = server.page(&token).unwrap();
    assert_eq!(page.status, 200, "{}", page.text());
    let mut replies = vec![page];
    replies.push(server.run(&token, first).unwrap());
    replies.push(server.run(&token, second).unwrap());
    for reply in &replies {
        let text = reply.text();
        for secret in [
            MARKER,
            "MIJHAR_PROJECT_",
            "MIJHAR_FOLDER_NAME",
            "MIJHAR_INITIAL_CITY",
            "mijhar_var_city",
        ] {
            assert!(!text.contains(secret), "{secret} in {text}");
        }
    }
    let mut keys = Vec::new();
    key_names(&replies[0].json().unwrap(), &mut keys);
    for forbidden in [
        "sql_query",
        "rows_sql",
        "values_query",
        "default_values",
        "project_id",
        "name",
        "dashboard_id",
        "folder_id",
    ] {
        assert!(
            !keys.iter().any(|key| key == forbidden),
            "{forbidden} in {keys:?}"
        );
    }
    if LIVE {
        assert_eq!(replies[1].status, 200);
        assert_eq!(replies[1].json().unwrap()["rows"], json!([[1]]));
    }
}

// --- test 2 ------------------------------------------------------------

#[tokio::test]
async fn errors_are_a_code_and_nothing_else() {
    let server = Server::start().await.unwrap();
    let (_, cookie) = server.admin().await.unwrap();
    let marked = |sql: &str| format!("{sql} /* {MARKER} */");
    let sqls = [
        marked("SELECT {{undefined_variable}} AS n"),
        marked("DELETE FROM numbers WHERE n = 1"),
        marked("SELECT 1 AS n"),
    ];
    let refs: Vec<&str> = sqls.iter().map(String::as_str).collect();
    let (dashboard, cards) = board(&server.pool, "alpha", &refs).await.unwrap();
    let (_, token) = server.link(&cookie, dashboard, &json!({})).unwrap();

    let template = server.run(&token, cards[0]).unwrap();
    assert_eq!(template.status, 422);
    is_code_only(&template, "template_undefined_variable").unwrap();
    let guard = server.run(&token, cards[1]).unwrap();
    assert_eq!(guard.status, 422);
    is_code_only(&guard, "sql_not_select").unwrap();
    if !LIVE {
        let unset = server.run(&token, cards[2]).unwrap();
        assert_eq!(unset.status, 503);
        is_code_only(&unset, "source_not_configured").unwrap();
    }
}

#[cfg(feature = "live-db")]
#[tokio::test]
async fn a_timeout_and_a_failed_query_are_a_code_and_nothing_else() {
    let server = Server::start().await.unwrap();
    let (_, cookie) = server.admin().await.unwrap();
    let pool = &server.pool;
    let slow = project(pool, "slow", "slow", 300).await.unwrap();
    let folder = folder(pool, None, "Folder").await.unwrap();
    let dashboard = dashboard(pool, folder, "Board", Vec::new()).await.unwrap();
    let heavy =
        format!("SELECT SUM(a.n * b.n + c.n) FROM numbers a, numbers b, numbers c /* {MARKER} */");
    let missing = format!("SELECT * FROM no_such_table /* {MARKER} */");
    let timeout = widget(pool, dashboard, &card(slow, ChartType::Table, &heavy))
        .await
        .unwrap();
    let failed = widget(pool, dashboard, &card(slow, ChartType::Table, &missing))
        .await
        .unwrap();
    let (_, token) = server.link(&cookie, dashboard, &json!({})).unwrap();

    let reply = server.run(&token, timeout).unwrap();
    assert_eq!(reply.status, 504);
    is_code_only(&reply, "query_timeout").unwrap();
    let reply = server.run(&token, failed).unwrap();
    assert_eq!(reply.status, 422);
    is_code_only(&reply, "query_failed").unwrap();
}

// --- test 3 ------------------------------------------------------------

#[tokio::test]
async fn an_unknown_a_malformed_and_a_cancelled_token_get_the_same_answer() {
    let server = Server::start().await.unwrap();
    let (_, cookie) = server.admin().await.unwrap();
    let (dashboard, cards) = board(&server.pool, "alpha", &["SELECT 1 AS n"])
        .await
        .unwrap();
    let (id, cancelled) = server.link(&cookie, dashboard, &json!({})).unwrap();
    let cancel = format!("/api/v1/admin/public-links/{id}");
    let sent = server.send(
        "DELETE",
        &cancel,
        &[("Origin", ORIGIN), ("Cookie", &cookie)],
        "",
    );
    assert_eq!(sent.unwrap().status, 204);

    let unknown = "ab".repeat(32);
    let tokens = [
        cancelled.as_str(),
        unknown.as_str(),
        "short",
        &unknown[..63],
        &format!("{unknown}0"),
        &unknown.to_uppercase(),
        &"g".repeat(64),
        "..%2f..%2fetc",
    ];
    let mut pages = Vec::new();
    let mut runs = Vec::new();
    for token in tokens {
        pages.push(server.page(token).unwrap());
        runs.push(server.run(token, cards[0]).unwrap());
    }
    for set in [&pages, &runs] {
        for reply in set {
            assert_eq!(reply.status, 404, "{}", reply.text());
            assert_eq!(reply.identity(), set[0].identity());
        }
        assert_eq!(
            set[0].json().unwrap(),
            json!({ "code": "public_link_not_found" })
        );
    }
}

// --- test 4 ------------------------------------------------------------

/// With a database the card's result is in the cache when the link ends;
/// without one nothing is cached, and the in-process test
/// `a_cached_result_stops_with_the_link` holds that half of the rule.
#[tokio::test]
async fn cancelling_a_link_stops_a_card_even_with_its_result_in_the_cache() {
    let server = Server::start().await.unwrap();
    let (_, cookie) = server.admin().await.unwrap();
    let (dashboard, cards) = board(&server.pool, "alpha", &["SELECT 1 AS n"])
        .await
        .unwrap();
    let (id, token) = server.link(&cookie, dashboard, &json!({})).unwrap();
    let before = server.run(&token, cards[0]).unwrap();
    assert_eq!(before.status, if LIVE { 200 } else { 503 });
    if LIVE {
        let again = server.run(&token, cards[0]).unwrap();
        assert_eq!(again.json().unwrap()["rows"], json!([[1]]));
    }

    let cancel = format!("/api/v1/admin/public-links/{id}");
    server
        .send(
            "DELETE",
            &cancel,
            &[("Origin", ORIGIN), ("Cookie", &cookie)],
            "",
        )
        .unwrap();
    let after = server.run(&token, cards[0]).unwrap();
    assert_eq!(after.status, 404);
    assert_eq!(
        after.json().unwrap(),
        json!({ "code": "public_link_not_found" })
    );
    assert_eq!(server.page(&token).unwrap().status, 404);
}

// --- test 5 ------------------------------------------------------------

#[tokio::test]
async fn a_body_cannot_change_the_saved_filters() {
    let server = Server::start().await.unwrap();
    let (_, cookie) = server.admin().await.unwrap();
    let pool = &server.pool;
    let project = project(pool, "alpha", "alpha", 10_000).await.unwrap();
    let folder = folder(pool, None, "Folder").await.unwrap();
    let mut city = text_filter("city", None);
    city.default_values = vec!["Initial".into()];
    let filters = vec![city, text_filter("other", None)];
    let dashboard = dashboard(pool, folder, "Board", filters).await.unwrap();
    let sql = "SELECT {{city}} AS city";
    let run_card = widget(pool, dashboard, &card(project, ChartType::Table, sql))
        .await
        .unwrap();
    let (_, token) = server
        .link(&cookie, dashboard, &json!({ "city": ["Riyadh"] }))
        .unwrap();

    let path = format!("/api/v1/public/{token}/widgets/{run_card}/run");
    let plain = server.post(&path, &[], "").unwrap();
    let bodies = [
        r#"{"filters":{"city":["Jeddah"]}}"#,
        r#"{"filters":{"other":["x"]},"extra":1}"#,
        "not json at all",
    ];
    for body in bodies {
        let sent = server
            .post(&path, &[("Content-Type", "application/json")], body)
            .unwrap();
        assert_eq!(sent.identity(), plain.identity(), "{body}");
        if LIVE {
            assert_eq!(sent.json().unwrap()["rows"], json!([["Riyadh"]]), "{body}");
        }
    }
}

// --- test 6 ------------------------------------------------------------

#[tokio::test]
async fn a_card_of_another_dashboard_is_not_found_with_a_valid_token() {
    let server = Server::start().await.unwrap();
    let (_, cookie) = server.admin().await.unwrap();
    let pool = &server.pool;
    let (dashboard, cards) = board(pool, "alpha", &["SELECT 1"]).await.unwrap();
    let (_, other) = board(pool, "beta", &["SELECT 2"]).await.unwrap();
    let text = WidgetInput {
        body: Some("hello".to_owned()),
        // A text card names no database.
        ..card(0, ChartType::Text, "")
    };
    let text = widget(pool, dashboard, &text).await.unwrap();
    let (_, token) = server.link(&cookie, dashboard, &json!({})).unwrap();

    for foreign in [other[0], 999_999] {
        let sent = server.run(&token, foreign).unwrap();
        assert_eq!(sent.status, 404);
        assert_eq!(
            sent.json().unwrap(),
            json!({ "code": "public_link_not_found" })
        );
    }
    let sent = server.run(&token, text).unwrap();
    assert_eq!(
        (sent.status, sent.json().unwrap()),
        (422, json!({ "code": "invalid_input" }))
    );
    assert_ne!(server.run(&token, cards[0]).unwrap().status, 404);
}

// --- test 7 ------------------------------------------------------------

#[tokio::test]
async fn an_admin_session_cookie_changes_nothing_on_a_public_path() {
    let server = Server::start().await.unwrap();
    let (_, cookie) = server.admin().await.unwrap();
    let (dashboard, cards) = board(&server.pool, "alpha", &["SELECT 1 AS n"])
        .await
        .unwrap();
    let (_, token) = server.link(&cookie, dashboard, &json!({})).unwrap();

    let page = format!("/api/v1/public/{token}");
    let run = format!("{page}/widgets/{}/run", cards[0]);
    let forged = [("Cookie", "mijhar_session=nonsense")];
    let signed = [("Cookie", cookie.as_str())];
    let page_plain = server.get(&page, &[]).unwrap();
    assert_eq!(page_plain.status, 200);
    assert_eq!(
        server.get(&page, &signed).unwrap().identity(),
        page_plain.identity()
    );
    assert_eq!(
        server.get(&page, &forged).unwrap().identity(),
        page_plain.identity()
    );
    let run_plain = server.post(&run, &[], "").unwrap();
    assert_eq!(
        server.post(&run, &signed, "").unwrap().identity(),
        run_plain.identity()
    );
    // The same cookie is a session where sessions are read.
    let me = server.get("/api/v1/auth/me", &signed).unwrap();
    assert_eq!(me.status, 200);
    assert_eq!(server.get("/api/v1/auth/me", &[]).unwrap().status, 401);
    assert!(!server.log().contains("admin-session"));
}

// --- test 8 ------------------------------------------------------------

#[tokio::test]
async fn the_121st_request_of_a_link_in_a_minute_is_refused_and_another_link_works() {
    let server = Server::start().await.unwrap();
    let (_, cookie) = server.admin().await.unwrap();
    let (dashboard, _) = board(&server.pool, "alpha", &["SELECT 1"]).await.unwrap();
    let (_, busy) = server.link(&cookie, dashboard, &json!({})).unwrap();
    let (_, calm) = server.link(&cookie, dashboard, &json!({})).unwrap();

    for n in 1..=120 {
        assert_eq!(server.page(&busy).unwrap().status, 200, "request {n}");
    }
    let refused = server.page(&busy).unwrap();
    assert_eq!(refused.status, 429);
    assert_eq!(refused.json().unwrap(), json!({ "code": "rate_limited" }));
    let wait: u64 = refused.header("retry-after").unwrap().parse().unwrap();
    assert!((1..=61).contains(&wait), "{wait}");
    // A run counts against the same 120, and another link is not touched.
    assert_eq!(server.run(&busy, 1).unwrap().status, 429);
    assert_eq!(server.page(&calm).unwrap().status, 200);
}

// --- test 9 ------------------------------------------------------------

#[tokio::test]
async fn every_public_answer_carries_the_three_headers() {
    let server = Server::start().await.unwrap();
    let (_, cookie) = server.admin().await.unwrap();
    let (dashboard, cards) = board(&server.pool, "alpha", &["SELECT {{x}}"])
        .await
        .unwrap();
    let (_, token) = server.link(&cookie, dashboard, &json!({})).unwrap();
    let unknown = "cd".repeat(32);
    let run = format!("/api/v1/public/{token}/widgets/{}/run", cards[0]);
    let replies = [
        server.page(&token).unwrap(),
        server.page(&unknown).unwrap(),
        server.page("bad").unwrap(),
        server.run(&token, cards[0]).unwrap(),
        server.run(&token, 999_999).unwrap(),
        // Refused by the `Origin` check before any public handler runs.
        server.send("POST", &run, &[], "").unwrap(),
        server
            .send("POST", &run, &[("Origin", "https://evil.example")], "")
            .unwrap(),
        // A method and a path the public router does not have.
        server.get(&run, &[]).unwrap(),
        server
            .get(&format!("/api/v1/public/{token}/nothing/here"), &[])
            .unwrap(),
        // The page of the app, with a token and without one.
        server.get(&format!("/p/{token}"), &[]).unwrap(),
        server.get(&format!("/p/{unknown}"), &[]).unwrap(),
        server.get("/p/", &[]).unwrap(),
    ];
    for (n, reply) in replies.iter().enumerate() {
        assert_eq!(
            reply.header("referrer-policy"),
            Some("no-referrer"),
            "reply {n}"
        );
        assert_eq!(
            reply.header("x-robots-tag"),
            Some("noindex, nofollow"),
            "reply {n}"
        );
        assert_eq!(reply.header("cache-control"), Some("no-store"), "reply {n}");
    }
    let codes: Vec<u16> = replies.iter().map(|reply| reply.status).collect();
    assert_eq!(&codes[..2], [200, 404]);
    assert_eq!(&codes[5..7], [403, 403]);
    // What is not public keeps its own headers.
    let health = server.get("/api/v1/health", &[]).unwrap();
    assert_eq!(health.header("x-robots-tag"), None);
    assert_ne!(health.header("cache-control"), Some("no-store"));
}

// --- test 10 -----------------------------------------------------------

#[tokio::test]
async fn the_token_is_shown_once_and_the_database_keeps_only_its_hash() {
    let server = Server::start().await.unwrap();
    let (_, cookie) = server.admin().await.unwrap();
    let (dashboard, _) = board(&server.pool, "alpha", &["SELECT 1"]).await.unwrap();
    let made = server.create_link(&cookie, dashboard, &json!({})).unwrap();
    let token = made.json().unwrap()["token"].as_str().unwrap().to_owned();
    assert_eq!(token.len(), 64);

    let signed = [("Cookie", cookie.as_str())];
    for path in [
        "/api/v1/admin/public-links",
        &format!("/api/v1/admin/public-links?dashboard_id={dashboard}"),
    ] {
        let listed = server.get(path, &signed).unwrap();
        assert_eq!(listed.status, 200);
        assert!(!listed.text().contains(&token));
        assert_eq!(listed.json().unwrap().as_array().unwrap().len(), 1);
    }
    let stored: String = sqlx::query_scalar("SELECT token_hash FROM public_links")
        .fetch_one(&server.pool)
        .await
        .unwrap();
    assert_ne!(stored, token);
    assert_eq!(stored, hex_sha256(&token));
    // Nothing the database wrote to disk, the log of its changes included.
    for name in ["mijhar.db", "mijhar.db-wal"] {
        let bytes = std::fs::read(server.dir.path().join(name)).unwrap_or_default();
        let found = bytes
            .windows(token.len())
            .any(|window| window == token.as_bytes());
        assert!(!found, "the token is in {name}");
    }
}

// --- test 11 -----------------------------------------------------------

#[tokio::test]
async fn a_public_run_is_logged_with_the_public_source_and_no_user() {
    let server = Server::start().await.unwrap();
    let (_, cookie) = server.admin().await.unwrap();
    let (dashboard, cards) = board(&server.pool, "alpha", &["SELECT 1 AS n"])
        .await
        .unwrap();
    let (_, token) = server.link(&cookie, dashboard, &json!({})).unwrap();
    server.run(&token, cards[0]).unwrap();

    let rows: Vec<(String, Option<i64>, Option<i64>, String)> =
        sqlx::query_as("SELECT source, user_id, widget_id, status FROM query_logs ORDER BY id")
            .fetch_all(&server.pool)
            .await
            .unwrap();
    let status = if LIVE { "ok" } else { "error" };
    assert_eq!(
        rows,
        [("public".to_owned(), None, Some(cards[0]), status.to_owned())]
    );
}

// --- the log -----------------------------------------------------------

#[tokio::test]
async fn the_server_log_never_holds_a_token() {
    let server = Server::start().await.unwrap();
    let (_, cookie) = server.admin().await.unwrap();
    let (dashboard, cards) = board(&server.pool, "alpha", &["SELECT 1 AS n"])
        .await
        .unwrap();
    let (id, token) = server.link(&cookie, dashboard, &json!({})).unwrap();
    server.page(&token).unwrap();
    server.run(&token, cards[0]).unwrap();
    let run = format!("/api/v1/public/{token}/widgets/{}/run", cards[0]);
    let refused = server
        .send("POST", &run, &[("Origin", "https://evil.example")], "")
        .unwrap();
    assert_eq!(refused.status, 403);
    server.get(&format!("/p/{token}"), &[]).unwrap();
    let cancel = format!("/api/v1/admin/public-links/{id}");
    server
        .send(
            "DELETE",
            &cancel,
            &[("Origin", ORIGIN), ("Cookie", &cookie)],
            "",
        )
        .unwrap();
    server.page(&token).unwrap();
    // The log is read by another thread; a refused request that has been
    // answered has been logged, but give the reader a moment to take it.
    std::thread::sleep(Duration::from_millis(300));

    let log = server.log();
    assert!(log.contains("cross-origin request rejected"), "{log}");
    assert!(!log.contains(&token), "{log}");
    assert!(!log.contains(&hex_sha256(&token)), "{log}");
    assert!(!log.contains("/public/") && !log.contains("/p/"), "{log}");
}
