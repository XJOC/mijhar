//! The program must keep exactly what `scripts/metabase-export.jq` keeps:
//! both read one stand-in Metabase, and every file the import reads has to
//! come out the same. A rule added to one side only fails here.

mod fake;
mod raw;
mod script;

use std::collections::BTreeSet;
use std::error::Error;
use std::fs;
use std::path::{Path, PathBuf};

use metabase_import::fetch::{Metabase, Secret, Summary, fetch};
use serde_json::{Value, json};

use raw::{raw_databases, raw_field, raw_table};
use script::{copy_script, export, fake_metabase};

type TestResult<T> = Result<T, Box<dyn Error>>;

const SECRET: &str = "session-secret-4821";
/// What the script saves for the risk report and the import never reads.
const SCRIPT_ONLY: [&str; 2] = ["viz-keys.json", "dashboards.json"];

fn fixture(path: &str) -> TestResult<Value> {
    let from = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
    Ok(serde_json::from_str(&fs::read_to_string(from.join(path))?)?)
}

/// Cards of every kind the fixtures hold, a dashboard with tabs, text cards
/// and filter sources, and the columns and tables they name.
fn metabase(dir: &Path) -> TestResult<PathBuf> {
    let api = fake_metabase(dir)?;
    let mut cards = Vec::new();
    for file in ["export/cards.json", "parity/card.json"] {
        let Value::Array(listed) = fixture(file)? else {
            return Err(format!("{file} is not a list").into());
        };
        cards.extend(listed);
    }
    cards.push(
        json!({"id": 900, "name": "bare", "visualization_settings": null,
                      "collection": null, "result_metadata": [{"fingerprint": 1}]}),
    );
    fs::write(api.join("card"), Value::Array(cards).to_string())?;
    fs::write(
        api.join("dashboard-list"),
        r#"[{"id": 1, "name": "Sales"}]"#,
    )?;
    fs::create_dir(api.join("dashboard"))?;
    let dashboard = fixture("parity/dashboard.json")?;
    fs::write(api.join("dashboard/1"), dashboard.to_string())?;
    for id in [31, 32, 33, 34, 40, 41, 42, 43, 44, 45, 46, 47, 48] {
        let mut field: Value = serde_json::from_str(&raw_field(id, "COL", "type/Integer"))?;
        if id == 40 {
            field["fk_target_field_id"] = json!(41);
        }
        fs::write(api.join(format!("field/{id}")), field.to_string())?;
    }
    for id in [10, 11, 12] {
        fs::write(api.join(format!("table/{id}")), raw_table(id, "T"))?;
    }
    fs::write(api.join("database"), raw_databases().to_string())?;
    // Only the newer exporter asks who it is.
    fs::create_dir(api.join("user"))?;
    fs::write(api.join("user/current"), r#"{"is_superuser": true}"#)?;
    Ok(api)
}

fn mail(api: &Path, routes: &[&str]) -> TestResult<()> {
    for route in routes {
        let from = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/mailings/api");
        fs::copy(from.join(format!("{route}.json")), api.join(route))?;
    }
    Ok(())
}

/// The JSON files under `dir`, as paths relative to it.
fn files(dir: &Path) -> TestResult<BTreeSet<String>> {
    let mut names = BTreeSet::new();
    for (under, prefix) in [
        (dir.to_owned(), ""),
        (dir.join("dashboards"), "dashboards/"),
    ] {
        for entry in fs::read_dir(under)? {
            let entry = entry?;
            if entry.file_type()?.is_file() {
                names.insert(format!("{prefix}{}", entry.file_name().to_string_lossy()));
            }
        }
    }
    Ok(names)
}

fn read(dir: &Path, name: &str) -> TestResult<Value> {
    Ok(serde_json::from_str(&fs::read_to_string(dir.join(name))?)?)
}

/// Exports the Metabase in `dir` both ways and compares every file.
async fn both(dir: &Path, api: PathBuf) -> TestResult<Summary> {
    let script = copy_script(dir)?;
    let output = export(&script, dir, SECRET)?;
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let theirs = dir.join("target/metabase-export");
    let ours = dir.join("ours");
    fs::create_dir(&ours)?;
    let server = fake::serve(api, SECRET).await?;
    let metabase = Metabase::new(&server.url, Secret::new(SECRET.to_owned()))?;
    let summary = fetch(&metabase, &ours).await?;
    // The program signs with the same value the script did.
    let sent = server.seen.lock().map_err(|_| "poisoned")?.sessions.clone();
    assert!(!sent.is_empty() && sent.iter().all(|value| value == SECRET));
    let mut expected = files(&theirs)?;
    expected.retain(|name| !SCRIPT_ONLY.contains(&name.as_str()));
    assert_eq!(files(&ours)?, expected);
    for name in expected {
        assert_eq!(read(&ours, &name)?, read(&theirs, &name)?, "{name}");
    }
    Ok(summary)
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn every_file_matches_the_script_with_the_newer_mail_api() {
    let dir = tempfile::tempdir().unwrap();
    let api = metabase(dir.path()).unwrap();
    mail(&api, &["notification", "alert", "pulse"]).unwrap();
    let summary = both(dir.path(), api).await.unwrap();
    assert!(summary.admin);
    assert_eq!((summary.dashboards, summary.databases), (1, 4));
    assert_eq!((summary.alerts, summary.subscriptions), (7, 4));
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn every_file_matches_the_script_on_an_older_metabase() {
    let dir = tempfile::tempdir().unwrap();
    let api = metabase(dir.path()).unwrap();
    mail(&api, &["alert", "pulse"]).unwrap();
    // Versions before 0.41 answer with the bare array.
    let bare = raw_databases()["data"].take();
    fs::write(api.join("database"), bare.to_string()).unwrap();
    let summary = both(dir.path(), api).await.unwrap();
    assert_eq!(summary.alerts, 3);
}
