//! Runs `scripts/metabase-export.sh` without a network. Each test runs a copy
//! of the script in a temporary folder, so the script writes to that
//! folder's `target/metabase-export` and never to the repository's own export.

use std::error::Error;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use serde_json::json;

type TestResult<T> = Result<T, Box<dyn Error>>;

/// Copies the script and its filter into `dir/scripts`.
fn copy_script(dir: &Path) -> TestResult<PathBuf> {
    let from = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../scripts");
    let to = dir.join("scripts");
    fs::create_dir(&to)?;
    for name in ["metabase-export.sh", "metabase-export.jq"] {
        fs::copy(from.join(name), to.join(name))?;
    }
    Ok(to.join("metabase-export.sh"))
}

/// Runs the script with `PATH` and the given variables only.
fn run(script: &Path, vars: &[(&str, &str)]) -> TestResult<Output> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    Ok(Command::new("bash")
        .arg(script)
        .env_clear()
        .env("PATH", path)
        .envs(vars.iter().copied())
        .output()?)
}

#[test]
fn without_a_session_or_a_key_it_names_both_and_writes_nothing() {
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let url = ("METABASE_URL", "http://127.0.0.1:9");
    let empty = [("METABASE_SESSION", ""), ("METABASE_API_KEY", "")];
    for vars in [vec![url], [&[url][..], &empty].concat()] {
        let output = run(&script, &vars).unwrap();
        assert!(!output.status.success());
        let stderr = String::from_utf8_lossy(&output.stderr);
        assert!(stderr.contains("METABASE_SESSION"), "{stderr}");
        assert!(stderr.contains("METABASE_API_KEY"), "{stderr}");
        assert!(!dir.path().join("target").exists());
    }
}

#[test]
fn a_session_export_saves_only_the_filtered_fields() {
    // curl reads file:// URLs, so a folder stands in for Metabase. The
    // dashboard list stays empty: `api/dashboard` cannot be both that list
    // and the folder of single dashboards.
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = dir.path().join("metabase/api");
    fs::create_dir_all(&api).unwrap();
    let cards = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/export/cards.json");
    fs::copy(cards, api.join("card")).unwrap();
    fs::write(api.join("dashboard"), "[]").unwrap();
    let collections = json!([
        {"id": "root", "name": "Our analytics"},
        {"id": 5, "name": "Sales", "location": "/", "personal_owner_id": 3}
    ]);
    fs::write(api.join("collection"), collections.to_string()).unwrap();

    let url = format!("file://{}", dir.path().join("metabase").display());
    let secret = "session-secret-4821";
    let output = run(
        &script,
        &[("METABASE_URL", &url), ("METABASE_SESSION", secret)],
    )
    .unwrap();
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    assert!(output.status.success(), "{stderr}");
    assert!(
        stdout.contains("saved 9 cards, 0 dashboards and 2 collections"),
        "{stdout}"
    );
    assert!(!stdout.contains(secret) && !stderr.contains(secret));

    let out = dir.path().join("target/metabase-export");
    let saved = fs::read_to_string(out.join("cards.json")).unwrap();
    assert!(saved.contains("\"Daily sales\""));
    for field in ["result_metadata", "fingerprint", "creator", "@example.com"] {
        assert!(!saved.contains(field), "{field} was saved");
    }
    let saved: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(out.join("collections.json")).unwrap()).unwrap();
    let expected = json!([
        {"id": "root", "name": "Our analytics"},
        {"id": 5, "name": "Sales"}
    ]);
    assert_eq!(saved, expected);
}
