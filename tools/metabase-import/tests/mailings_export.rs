//! The alerts and dashboard subscriptions `scripts/metabase-export.sh`
//! saves, from each of Metabase's two APIs. The responses in
//! `fixtures/mailings/api` are written by hand in Metabase's shapes, with
//! the secrets those carry; what the script must keep of them is in
//! `fixtures/mailings/export` and `fixtures/mailings/old`.

mod script;

use std::error::Error;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Output;

use serde_json::Value;
use tempfile::TempDir;

use script::{copy_script, export, fake_metabase};

type TestResult<T> = Result<T, Box<dyn Error>>;

fn fixture(name: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures/mailings")
        .join(name)
}

fn json_of(path: &Path) -> TestResult<Value> {
    Ok(serde_json::from_str(&fs::read_to_string(path)?)?)
}

/// Runs the script on a Metabase that answers the `routes` fixtures. The
/// folder must outlive what is read from it.
fn exported(routes: &[(&str, &str)]) -> TestResult<(Output, TempDir)> {
    let dir = tempfile::tempdir()?;
    let script = copy_script(dir.path())?;
    let api = fake_metabase(dir.path())?;
    fs::write(api.join("card"), "[]")?;
    for (route, file) in routes {
        fs::copy(fixture("api").join(file), api.join(route))?;
    }
    let output = export(&script, dir.path(), "session")?;
    Ok((output, dir))
}

/// The two saved files, and what the script printed. No file may hold any of
/// what the raw responses carry beyond the allowed fields.
fn saved(routes: &[(&str, &str)]) -> TestResult<(Value, Value, String)> {
    let (output, dir) = exported(routes)?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).into());
    }
    let out = dir.path().join("target/metabase-export");
    for name in ["alerts.json", "subscriptions.json"] {
        let text = fs::read_to_string(out.join(name))?;
        for secret in [
            "SECRET",
            "secret",
            "hooks.example.com",
            "creator@",
            "channel/",
        ] {
            if text.contains(secret) {
                return Err(format!("{name} holds {secret}").into());
            }
        }
    }
    Ok((
        json_of(&out.join("alerts.json"))?,
        json_of(&out.join("subscriptions.json"))?,
        String::from_utf8(output.stdout)?,
    ))
}

#[test]
fn the_newer_api_is_saved_by_name_with_no_channel_address_or_header() {
    let routes = [
        ("notification", "notification.json"),
        // Newer versions still answer the older route, with less in it.
        ("alert", "alert.json"),
        ("pulse", "pulse.json"),
    ];
    let (alerts, subscriptions, stdout) = saved(&routes).unwrap();
    assert_eq!(alerts, json_of(&fixture("export/alerts.json")).unwrap());
    assert_eq!(
        subscriptions,
        json_of(&fixture("export/subscriptions.json")).unwrap()
    );
    assert!(
        stdout.contains("saved 7 alerts (from /api/notification) and 4 dashboard subscriptions"),
        "{stdout}"
    );
}

#[test]
fn an_older_metabase_without_notifications_is_read_from_its_alerts() {
    let routes = [("alert", "alert.json"), ("pulse", "pulse.json")];
    let (alerts, _, stdout) = saved(&routes).unwrap();
    assert_eq!(alerts, json_of(&fixture("old/alerts.json")).unwrap());
    assert!(
        stdout.contains("saved 3 alerts (from /api/alert)"),
        "{stdout}"
    );
}

#[test]
fn an_empty_newer_list_leaves_the_alerts_to_the_older_route() {
    let (output, dir) = exported(&[("alert", "alert.json")]).unwrap();
    assert!(output.status.success());
    let out = dir.path().join("target/metabase-export");
    assert_eq!(
        json_of(&out.join("alerts.json")).unwrap(),
        json_of(&fixture("old/alerts.json")).unwrap()
    );

    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = fake_metabase(dir.path()).unwrap();
    fs::write(api.join("card"), "[]").unwrap();
    // Metabase's own mails are there, and no card alert.
    let system = r#"[{"id": 1, "payload_type": "notification/system-event", "payload": null}]"#;
    fs::write(api.join("notification"), system).unwrap();
    fs::copy(fixture("api/alert.json"), api.join("alert")).unwrap();
    assert!(
        export(&script, dir.path(), "session")
            .unwrap()
            .status
            .success()
    );
    let out = dir.path().join("target/metabase-export");
    assert_eq!(
        json_of(&out.join("alerts.json")).unwrap(),
        json_of(&fixture("old/alerts.json")).unwrap()
    );
}

#[test]
fn an_older_list_that_names_no_card_fails_the_export() {
    // What a newer Metabase answers on `/api/alert`: the card has no id.
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = fake_metabase(dir.path()).unwrap();
    fs::write(api.join("card"), "[]").unwrap();
    let alert = r#"[{"id": 1, "alert_condition": "rows", "card": {"name": "c"}, "channels": []}]"#;
    fs::write(api.join("alert"), alert).unwrap();
    let output = export(&script, dir.path(), "session").unwrap();
    assert!(!output.status.success());
    assert!(String::from_utf8_lossy(&output.stderr).contains("names no card"));
}

#[test]
fn a_metabase_with_neither_route_fails_the_export() {
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = fake_metabase(dir.path()).unwrap();
    fs::write(api.join("card"), "[]").unwrap();
    fs::remove_file(api.join("alert")).unwrap();
    let output = export(&script, dir.path(), "session").unwrap();
    assert!(!output.status.success());
    let stderr = String::from_utf8_lossy(&output.stderr);
    assert!(stderr.contains("/api/notification"), "{stderr}");
}
