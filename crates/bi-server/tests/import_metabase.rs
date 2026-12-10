//! `mijhar import-metabase` as the owner runs it: a second process writing the
//! database while the server holds it open, against a stand-in Metabase.

#![cfg(unix)]

use std::error::Error;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Output, Stdio};
use std::time::Duration;

use axum::Router;
use axum::http::{HeaderMap, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use serde_json::{Value, json};
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, SqliteConnection};

type TestResult<T> = Result<T, Box<dyn Error>>;

const KEY: &str = "mb_key-sentinel-5521=";
const PASSWORD: &str = "pw-sentinel-9087";

/// One MySQL database, a collection with a dashboard of one question, and a
/// key that is an admin's.
fn answers(path: &str) -> Option<Value> {
    let card = json!({"id": 7, "name": "Orders", "display": "table", "database_id": 2,
        "collection_id": 5, "result_metadata": [{"fingerprint": "data-sentinel-1"}],
        "dataset_query": {"type": "native", "database": 2,
                          "native": {"query": "SELECT id FROM orders"}}});
    Some(match path {
        "user/current" => json!({"is_superuser": true}),
        "card" => json!([card]),
        "dashboard" => json!([{"id": 3, "name": "Sales"}]),
        "dashboard/3" => json!({"id": 3, "name": "Sales", "collection_id": 5,
            "dashcards": [{"card_id": 7, "row": 0, "col": 0, "size_x": 12, "size_y": 6}]}),
        "collection" => json!([{"id": 5, "name": "Shop", "location": "/"}]),
        "database" => json!({"data": [{"id": 2, "name": "Shop", "engine": "mysql",
            "details": {"host": "db.example.com", "port": 3306, "dbname": "shop",
                        "user": "reader", "password": PASSWORD}}]}),
        "alert" | "pulse" => json!([]),
        _ => return None,
    })
}

async fn answer(headers: HeaderMap, uri: Uri) -> Response {
    if headers.get("x-api-key").and_then(|v| v.to_str().ok()) != Some(KEY) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    match answers(uri.path().trim_start_matches("/api/")) {
        Some(body) => {
            let json = [(header::CONTENT_TYPE, "application/json")];
            (json, body.to_string()).into_response()
        }
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn metabase() -> TestResult<String> {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
    let url = format!("http://{}", listener.local_addr()?);
    tokio::spawn(async move { axum::serve(listener, Router::new().fallback(answer)).await });
    Ok(url)
}

/// A running mijhar, killed when dropped.
struct Server {
    process: Child,
    _log: std::io::Lines<BufReader<std::process::ChildStdout>>,
    db: PathBuf,
    _dir: tempfile::TempDir,
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.process.kill();
        let _ = self.process.wait();
    }
}

fn server() -> TestResult<Server> {
    let dir = tempfile::tempdir()?;
    let db = dir.path().join("mijhar.db");
    let mut process = Command::new(env!("CARGO_BIN_EXE_mijhar"))
        .env_clear()
        .env("DATABASE_PATH", &db)
        .env("BIND_ADDR", "127.0.0.1:0")
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let mut log = BufReader::new(process.stdout.take().ok_or("no stdout")?).lines();
    let listening = log
        .by_ref()
        .map_while(Result::ok)
        .any(|line| line.contains("listening"));
    assert!(listening, "server exited before listening");
    Ok(Server {
        process,
        _log: log,
        db,
        _dir: dir,
    })
}

/// The command with only the variables given here.
fn command(db: &Path, url: &str, args: &[&str]) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_mijhar"));
    command
        .env_clear()
        .env("DATABASE_PATH", db)
        .args(["import-metabase", "--url", url])
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    command
}

fn said(output: &Output) -> String {
    let both = [&output.stdout[..], &output.stderr[..]].concat();
    String::from_utf8_lossy(&both).into_owned()
}

/// Runs the command with the key in the environment or on standard input,
/// and checks that nothing secret was printed.
fn import(db: &Path, url: &str, args: &[&str], on_stdin: bool) -> TestResult<Output> {
    let mut command = command(db, url, args);
    if !on_stdin {
        command.env("METABASE_API_KEY", KEY);
    }
    let mut child = command.spawn()?;
    let mut stdin = child.stdin.take().ok_or("no stdin")?;
    if on_stdin {
        writeln!(stdin, "{KEY}")?;
    }
    drop(stdin);
    let output = child.wait_with_output()?;
    let said = said(&output);
    for secret in ["key-sentinel", PASSWORD, "data-sentinel"] {
        assert!(!said.contains(secret), "{secret} was printed: {said}");
    }
    assert!(output.status.success(), "{said}");
    Ok(output)
}

async fn connect(db: &Path) -> TestResult<SqliteConnection> {
    Ok(SqliteConnectOptions::new().filename(db).connect().await?)
}

/// Dashboards, saved questions, databases and folders.
async fn held(db: &Path) -> TestResult<(i64, i64, i64, i64)> {
    let mut connection = connect(db).await?;
    Ok(sqlx::query_as(
        "SELECT (SELECT COUNT(*) FROM dashboards), (SELECT COUNT(*) FROM questions), \
                (SELECT COUNT(*) FROM projects), (SELECT COUNT(*) FROM folders)",
    )
    .fetch_one(&mut connection)
    .await?)
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_trial_writes_nothing_then_apply_moves_and_a_second_run_adds_nothing() {
    let url = metabase().await.unwrap();
    let server = server().unwrap();

    let trial = import(&server.db, &url, &[], false).unwrap();
    let report = String::from_utf8(trial.stdout).unwrap();
    assert!(report.contains("لوحات جديدة: 1"), "{report}");
    assert_eq!(held(&server.db).await.unwrap(), (0, 0, 0, 0));

    // The key typed or piped in works as the one in the environment does.
    import(&server.db, &url, &["--apply"], true).unwrap();
    assert_eq!(held(&server.db).await.unwrap(), (1, 1, 1, 1));

    import(&server.db, &url, &["--apply"], false).unwrap();
    assert_eq!(held(&server.db).await.unwrap(), (1, 1, 1, 1));
}

/// The server writes while the import runs: the import waits for the lock
/// instead of failing.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn apply_waits_for_a_write_in_progress() {
    let url = metabase().await.unwrap();
    let server = server().unwrap();
    let mut writer = connect(&server.db).await.unwrap();
    sqlx::query("BEGIN IMMEDIATE")
        .execute(&mut writer)
        .await
        .unwrap();

    let (db, address) = (server.db.clone(), url.clone());
    let running = tokio::task::spawn_blocking(move || {
        import(&db, &address, &["--apply"], false).map_err(|e| e.to_string())
    });
    // Shorter than the 5 seconds SQLite waits for a lock.
    tokio::time::sleep(Duration::from_secs(2)).await;
    assert!(!running.is_finished(), "it did not wait for the lock");
    sqlx::query("COMMIT").execute(&mut writer).await.unwrap();

    running.await.unwrap().unwrap();
    assert_eq!(held(&server.db).await.unwrap(), (1, 1, 1, 1));
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_refused_key_fails_without_printing_it() {
    let url = metabase().await.unwrap();
    let server = server().unwrap();
    let output = command(&server.db, &url, &["--apply"])
        .env("METABASE_API_KEY", "mb_wrong-key-sentinel")
        .output()
        .unwrap();
    assert!(!output.status.success());
    let said = said(&output);
    assert!(said.contains("401"), "{said}");
    assert!(!said.contains("wrong-key-sentinel"), "{said}");
    assert_eq!(held(&server.db).await.unwrap(), (0, 0, 0, 0));
}
