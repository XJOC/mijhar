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

/// A folder that stands in for Metabase: curl reads file:// URLs. The
/// dashboard list stays empty: `api/dashboard` cannot be both that list and
/// the folder of single dashboards. Returns the `api` folder.
fn fake_metabase(dir: &Path) -> TestResult<PathBuf> {
    let api = dir.join("metabase/api");
    fs::create_dir_all(api.join("field"))?;
    fs::write(api.join("dashboard"), "[]")?;
    let collections = json!([
        {"id": "root", "name": "Our analytics"},
        {"id": 5, "name": "Sales", "location": "/", "personal_owner_id": 3}
    ]);
    fs::write(api.join("collection"), collections.to_string())?;
    Ok(api)
}

/// `GET /api/field/<id>` as Metabase sends it, with the column statistics
/// and table details the filter has to drop.
fn raw_field(id: i64, name: &str, base_type: &str) -> String {
    json!({
        "id": id, "name": name, "display_name": name, "base_type": base_type,
        "effective_type": base_type, "semantic_type": null, "has_field_values": "list",
        "fingerprint": {"global": {"distinct-count": 812, "nil%": 0.0}},
        "table_id": 10,
        "table": {"id": 10, "name": "ORDERS", "schema": "PUBLIC", "db_id": 2,
                  "display_name": "Orders", "db": {"id": 2, "engine": "mysql"}}
    })
    .to_string()
}

/// Runs the script against the folder `fake_metabase` made in `dir`.
fn export(script: &Path, dir: &Path, secret: &str) -> TestResult<Output> {
    let url = format!("file://{}", dir.join("metabase").display());
    run(
        script,
        &[("METABASE_URL", &url), ("METABASE_SESSION", secret)],
    )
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
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = fake_metabase(dir.path()).unwrap();
    let cards = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/export/cards.json");
    fs::copy(cards, api.join("card")).unwrap();
    // The Field Filters of cards 4, 10 and 11 name field 31, and those of
    // cards 10, 12 and 13 fields 32 to 34.
    for (id, name) in [
        (31, "CREATED_AT"),
        (32, "STATUS"),
        (33, "SHIPPED_ON"),
        (34, "REGION"),
    ] {
        fs::write(
            api.join(format!("field/{id}")),
            raw_field(id, name, "type/Text"),
        )
        .unwrap();
    }

    let secret = "session-secret-4821";
    let output = export(&script, dir.path(), secret).unwrap();
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    assert!(output.status.success(), "{stderr}");
    assert!(
        stdout.contains("saved 13 cards, 0 dashboards, 2 collections and 4 fields"),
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

/// Field 31 is named twice, once in each shape Metabase uses. `status`
/// names its column instead of an id: the folder has no file for it, so
/// requesting it would fail the export.
fn cards_naming_fields() -> serde_json::Value {
    json!([
        {"id": 1, "dataset_query": {"type": "native", "native": {
            "query": "SELECT 1 FROM orders WHERE {{created}} AND {{status}}",
            "template-tags": {
                "created": {"id": "tag-id-5513", "name": "created", "display-name": "Created",
                            "type": "dimension", "widget-type": "date/all-options",
                            "required": true, "default": "vip-customer-9431",
                            "alias": "o.created_at", "dimension": ["field", 31, null]},
                "status": {"id": "tag-id-5514", "name": "status", "type": "dimension",
                           "widget-type": "string/=",
                           "dimension": ["field", "status", {"base-type": "type/Text"}]}}}}},
        {"id": 2, "dataset_query": {"lib/type": "mbql/query", "stages": [{
            "lib/type": "mbql.stage/native",
            "native": "SELECT 2 FROM orders WHERE {{since}} AND {{total}}",
            "template-tags": {
                "since": {"type": "dimension", "widget-type": "date/range",
                          "alias": "`o`.`created_at`",
                          "dimension": ["field", {"base-type": "type/DateTime"}, 31]},
                "total": {"type": "dimension", "widget-type": "number/>=",
                          "dimension": ["field", {"lib/uuid": "u-1"}, 42]}}}]}}
    ])
}

#[test]
fn each_field_a_variable_names_is_requested_once_and_saved_with_allowed_keys() {
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = fake_metabase(dir.path()).unwrap();
    fs::write(api.join("card"), cards_naming_fields().to_string()).unwrap();
    fs::write(
        api.join("field/31"),
        raw_field(31, "CREATED_AT", "type/DateTime"),
    )
    .unwrap();
    fs::write(api.join("field/42"), raw_field(42, "TOTAL", "type/Decimal")).unwrap();

    let output = export(&script, dir.path(), "session-secret-4821").unwrap();
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    assert!(output.status.success(), "{stderr}");
    assert!(stdout.contains("2 collections and 2 fields"), "{stdout}");

    // Each response is appended to the file, so a field requested twice
    // would appear twice.
    let out = dir.path().join("target/metabase-export");
    let fields: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(out.join("fields.json")).unwrap()).unwrap();
    let table = json!({"name": "ORDERS", "schema": "PUBLIC"});
    let expected = json!([
        {"id": 31, "name": "CREATED_AT", "base_type": "type/DateTime", "table": table},
        {"id": 42, "name": "TOTAL", "base_type": "type/Decimal", "table": table}
    ]);
    assert_eq!(fields, expected);

    let cards: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(out.join("cards.json")).unwrap()).unwrap();
    let expected = json!({
        "created": {"display-name": "Created", "type": "dimension",
                    "widget-type": "date/all-options", "required": true,
                    "alias": "o.created_at", "dimension": ["field", 31, null]},
        "status": {"type": "dimension", "widget-type": "string/=",
                   "dimension": ["field", "status", {"base-type": "type/Text"}]}
    });
    assert_eq!(
        cards[0]["dataset_query"]["native"]["template-tags"],
        expected
    );
    let since = &cards[1]["dataset_query"]["stages"][0]["template-tags"]["since"];
    assert_eq!(since["alias"], json!("`o`.`created_at`"));
    assert_eq!(
        since["dimension"],
        json!(["field", {"base-type": "type/DateTime"}, 31])
    );
}

#[test]
fn a_field_that_fails_to_load_fails_the_export() {
    // Field 31 loads and field 99 does not. Without the failure the file
    // would hold field 31 alone and the report would undercount.
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = fake_metabase(dir.path()).unwrap();
    let cards = json!([{"id": 1, "dataset_query": {"type": "native", "native": {
        "query": "SELECT 1 FROM orders WHERE {{a}} AND {{b}}",
        "template-tags": {
            "a": {"type": "dimension", "dimension": ["field", 31, null]},
            "b": {"type": "dimension", "dimension": ["field", 99, null]}}}}}]);
    fs::write(api.join("card"), cards.to_string()).unwrap();
    fs::write(
        api.join("field/31"),
        raw_field(31, "CREATED_AT", "type/DateTime"),
    )
    .unwrap();

    let output = export(&script, dir.path(), "session-secret-4821").unwrap();
    assert!(!output.status.success());
    let out = dir.path().join("target/metabase-export");
    assert!(!out.join("fields.json").exists());
}
