//! Runs `scripts/metabase-export.sh` without a network. Each test runs a copy
//! of the script in a temporary folder, so the script writes to that
//! folder's `target/metabase-export` and never to the repository's own export.

use std::error::Error;
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use serde_json::{Value, json};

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
/// dashboard list stays empty and is read from `api/dashboard-list` by the curl shim, as `api/dashboard` cannot be both that list and
/// the folder of single dashboards. Returns the `api` folder.
fn fake_metabase(dir: &Path) -> TestResult<PathBuf> {
    let api = dir.join("metabase/api");
    fs::create_dir_all(api.join("field"))?;
    fs::create_dir(api.join("table"))?;
    fs::write(api.join("dashboard-list"), "[]")?;
    fs::write(api.join("database"), r#"{"data": [], "total": 0}"#)?;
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
        "id": id, "name": name, "display_name": format!("Shown {name}"), "base_type": base_type,
        "effective_type": base_type, "semantic_type": null, "has_field_values": "list",
        "fingerprint": {"global": {"distinct-count": 812, "nil%": 0.0}},
        "table_id": 10,
        "table": {"id": 10, "name": "ORDERS", "schema": "PUBLIC", "db_id": 2,
                  "display_name": "Orders", "db": {"id": 2, "engine": "mysql"}}
    })
    .to_string()
}

/// `GET /api/table/<id>/query_metadata` as Metabase sends it (the curl shim
/// serves it from `table/<id>`), with the column statistics and database
/// details the filter has to drop. Column `id * 100 + 1` is sensitive and
/// `id * 100 + 2` retired, so neither may be saved.
fn raw_table(id: i64, name: &str) -> String {
    json!({
        "id": id, "name": name, "schema": "PUBLIC", "db_id": 2,
        "display_name": format!("Shown {name}"),
        "description": "Every row", "entity_type": "entity/GenericTable", "active": true,
        "db": {"id": 2, "engine": "mysql"},
        "fields": [
            raw_column(id * 100, id, "ID", "normal"),
            raw_column(id * 100 + 1, id, "SECRET", "sensitive"),
            raw_column(id * 100 + 2, id, "OLD", "retired"),
            raw_column(id * 100 + 3, id, "HIDDEN_BUT_KEPT", "hidden")
        ]
    })
    .to_string()
}

fn raw_column(id: i64, table: i64, name: &str, visibility: &str) -> Value {
    json!({"id": id, "name": name, "table_id": table, "base_type": "type/Text",
           "display_name": format!("Shown {name}"), "visibility_type": visibility,
           "fingerprint": {"global": {"distinct-count": 9}}, "has_field_values": "list",
           "semantic_type": "type/Category", "description": "private note"})
}

/// Runs the script against the folder `fake_metabase` made in `dir`.
fn export(script: &Path, dir: &Path, secret: &str) -> TestResult<Output> {
    let url = format!("file://{}", dir.join("metabase").display());
    let path = curl_shim(dir)?;
    run(
        script,
        &[
            ("METABASE_URL", &url),
            ("METABASE_SESSION", secret),
            ("PATH", &path),
        ],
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
    // cards 10, 12 and 13 fields 32 to 34. Builder question 3 reads table 10.
    fs::write(api.join("table/10"), raw_table(10, "ORDERS")).unwrap();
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
        stdout.contains(
            "saved 13 cards, 0 dashboards, 2 collections, 6 fields and 1 tables, plus 0 databases"
        ),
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
    assert!(
        stdout.contains("2 collections, 2 fields and 0 tables"),
        "{stdout}"
    );

    // Each response is appended to the file, so a field requested twice
    // would appear twice.
    let out = dir.path().join("target/metabase-export");
    let fields: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(out.join("fields.json")).unwrap()).unwrap();
    let table = json!({"name": "ORDERS", "schema": "PUBLIC"});
    let expected = json!([
        {"id": 31, "name": "CREATED_AT", "display_name": "Shown CREATED_AT",
         "base_type": "type/DateTime", "table": table, "table_id": 10},
        {"id": 42, "name": "TOTAL", "display_name": "Shown TOTAL",
         "base_type": "type/Decimal", "table": table, "table_id": 10}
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

/// Keys that describe the data, which no saved file may hold. The parity
/// fixture carries each of them.
const DATA_KEYS: [&str; 5] = [
    "\"result_metadata\"",
    "\"fingerprint\"",
    "\"source-metadata\"",
    "\"lib/stage-metadata\"",
    "@example.com",
];

/// The fields the builder questions in `parity/card.json` name. Field 40 is
/// the foreign key an implicit join goes through, so it points at field 41.
const PARITY_FIELDS: [(i64, &str); 7] = [
    (40, "PRODUCT_ID"),
    (41, "ID"),
    (42, "TIER"),
    (43, "TOTAL"),
    (44, "CREATED_AT"),
    (45, "CATEGORY"),
    (46, "PERSON_ID"),
];

/// The tables they read: 10 twice, 11 and 12 in a join each.
const PARITY_TABLES: [(i64, &str); 3] = [(10, "ORDERS"), (11, "PRODUCTS"), (12, "PEOPLE")];

fn parity_fixture(name: &str) -> TestResult<Value> {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/parity");
    Ok(serde_json::from_str(&fs::read_to_string(dir.join(name))?)?)
}

fn read_saved(out: &Path, name: &str) -> TestResult<Value> {
    Ok(serde_json::from_str(&fs::read_to_string(out.join(name))?)?)
}

/// The data keys found in any file the export saved.
fn saved_data_keys(out: &Path) -> TestResult<Vec<&'static str>> {
    let mut text = String::new();
    for entry in fs::read_dir(out)?.chain(fs::read_dir(out.join("dashboards"))?) {
        let path = entry?.path();
        if path.is_file() {
            text.push_str(&fs::read_to_string(path)?);
        }
    }
    Ok(DATA_KEYS
        .into_iter()
        .filter(|key| text.contains(key))
        .collect())
}

/// A Metabase that serves `parity/card.json` and what its questions name.
fn parity_metabase(dir: &Path) -> TestResult<()> {
    let api = fake_metabase(dir)?;
    fs::write(api.join("card"), parity_fixture("card.json")?.to_string())?;
    for (id, name) in PARITY_FIELDS {
        let mut field: Value = serde_json::from_str(&raw_field(id, name, "type/Integer"))?;
        if id == 40 {
            field["fk_target_field_id"] = json!(41);
        }
        fs::write(api.join(format!("field/{id}")), field.to_string())?;
    }
    for (id, name) in PARITY_TABLES {
        fs::write(api.join(format!("table/{id}")), raw_table(id, name))?;
    }
    Ok(())
}

/// The chart setting keys of `parity/card.json` per chart type: every key
/// of the bar chart, including the one `cards.json` does not keep.
fn chart_setting_keys(raw: &Value) -> TestResult<Value> {
    let settings = raw[0]["visualization_settings"]
        .as_object()
        .ok_or("no bar settings")?;
    let bar_keys: serde_json::Map<String, Value> =
        settings.keys().map(|key| (key.clone(), json!(1))).collect();
    Ok(json!({
        "bar": {"cards": 1, "keys": bar_keys,
                "column_settings": {"currency": 1, "date_style": 1, "number_style": 1},
                "series_settings": {"axis": 1, "color": 1, "display": 1, "title": 1}},
        "pie": {"cards": 1, "keys": {}, "column_settings": {}, "series_settings": {}},
        "table": {"cards": 2, "keys": {"table.pivot": 1}, "column_settings": {},
                  "series_settings": {}}
    }))
}

#[test]
fn builder_questions_and_chart_settings_are_kept_and_what_they_name_is_saved_once() {
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    parity_metabase(dir.path()).unwrap();
    let output = export(&script, dir.path(), "session-secret-4821").unwrap();
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let line = "saved 4 cards, 0 dashboards, 2 collections, 13 fields and 3 tables";
    assert!(stdout.contains(line), "{stdout}");

    let out = dir.path().join("target/metabase-export");
    assert_eq!(saved_data_keys(&out).unwrap(), Vec::<&str>::new());
    let raw = parity_fixture("card.json").unwrap();
    let cards = read_saved(&out, "cards.json").unwrap();
    // Builder definitions are kept whole, filter values included, without
    // the column statistics Metabase puts in them.
    let mut stage = raw[0]["dataset_query"]["stages"][0].clone();
    stage.as_object_mut().unwrap().remove("lib/stage-metadata");
    assert_eq!(cards[0]["dataset_query"]["stages"][0], stage);
    let mut query = raw[1]["dataset_query"]["query"].clone();
    query.as_object_mut().unwrap().remove("source-metadata");
    assert_eq!(cards[1]["dataset_query"]["query"], query);
    assert_eq!(cards[2]["dataset_query"], raw[2]["dataset_query"]);
    let stages = &raw[3]["dataset_query"]["stages"];
    assert_eq!(&cards[3]["dataset_query"]["stages"], stages);
    assert_eq!(
        (&cards[3]["type"], &cards[3]["dataset"]),
        (&json!("model"), &json!(true))
    );

    let mut settings = raw[0]["visualization_settings"].clone();
    let kept = settings.as_object_mut().unwrap();
    assert!(kept.remove("graph.x_axis.title_text").is_some());
    kept["series_settings"] = json!({"sum": {"display": "line", "axis": "right"}});
    assert_eq!(cards[0]["visualization_settings"], settings);
    let keys = read_saved(&out, "viz-keys.json").unwrap();
    assert_eq!(keys, chart_setting_keys(&raw).unwrap());

    let table = json!({"name": "ORDERS", "schema": "PUBLIC"});
    let mut fields: Vec<Value> = PARITY_FIELDS
        .iter()
        .map(|&(id, name)| {
            json!({"id": id, "name": name, "display_name": format!("Shown {name}"),
                   "base_type": "type/Integer", "table": table, "table_id": 10})
        })
        .collect();
    fields[0]["fk_target_field_id"] = json!(41);
    // Then the columns of each table, as `query_metadata` lists them.
    for (table, _) in PARITY_TABLES {
        for (offset, name) in [(0, "ID"), (3, "HIDDEN_BUT_KEPT")] {
            fields.push(json!({"id": table * 100 + offset, "name": name,
                               "base_type": "type/Text", "table_id": table}));
        }
    }
    assert_eq!(read_saved(&out, "fields.json").unwrap(), json!(fields));
    let tables: Vec<Value> = PARITY_TABLES
        .iter()
        .map(|&(id, name)| {
            json!({"id": id, "name": name, "schema": "PUBLIC", "db_id": 2,
                   "display_name": format!("Shown {name}")})
        })
        .collect();
    assert_eq!(read_saved(&out, "tables.json").unwrap(), json!(tables));
}

/// Puts a `curl` in front of the real one that reads the dashboard list
/// from `api/dashboard-list`: on disk, `api/dashboard` cannot be both that
/// list and the folder of single dashboards. The same for
/// `api/table/<id>/query_metadata`, read from `api/table/<id>`. Returns the
/// `PATH` to run with.
fn curl_shim(dir: &Path) -> TestResult<String> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    let real = std::env::split_paths(&path)
        .map(|d| d.join("curl"))
        .find(|c| c.is_file())
        .ok_or("curl is not on PATH")?;
    let bin = dir.join("bin");
    fs::create_dir_all(&bin)?;
    let shim = format!(
        "#!/bin/bash\nargs=(\"$@\")\nlast=$(($# - 1))\n\
         case ${{args[$last]}} in */api/dashboard) args[$last]=${{args[$last]}}-list ;; \
         */query_metadata) args[$last]=${{args[$last]%/query_metadata}} ;; esac\n\
         exec '{}' \"${{args[@]}}\"\n",
        real.display()
    );
    fs::write(bin.join("curl"), shim)?;
    fs::set_permissions(bin.join("curl"), fs::Permissions::from_mode(0o755))?;
    Ok(format!("{}:{}", bin.display(), path.to_string_lossy()))
}

/// The `public_uuid` of `parity/dashboard.json`.
const PUBLIC_UUID: &str = "9f1c6d52-7a4e-4b8e-a3c1-5d2f0b7e6a11";

/// `parity/dashboard.kept.json` holds what the filter keeps of
/// `parity/dashboard.json`.
#[test]
fn tabs_dashboard_cards_and_filter_sources_are_kept_and_their_fields_saved() {
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = fake_metabase(dir.path()).unwrap();
    fs::write(api.join("card"), "[]").unwrap();
    fs::write(
        api.join("dashboard-list"),
        r#"[{"id": 1, "name": "Sales"}]"#,
    )
    .unwrap();
    fs::create_dir(api.join("dashboard")).unwrap();
    let dashboard = parity_fixture("dashboard.json").unwrap();
    fs::write(api.join("dashboard/1"), dashboard.to_string()).unwrap();
    // Field 47 is the column a filter is mapped to on two builder questions,
    // and field 48 the column filter p2 takes its values from.
    for (id, name) in [(47, "REGION"), (48, "CITY")] {
        let field = raw_field(id, name, "type/Text");
        fs::write(api.join(format!("field/{id}")), field).unwrap();
    }

    let path = curl_shim(dir.path()).unwrap();
    let url = format!("file://{}", dir.path().join("metabase").display());
    let vars = [
        ("PATH", path.as_str()),
        ("METABASE_URL", &url),
        ("METABASE_SESSION", "session-secret-4821"),
    ];
    let output = run(&script, &vars).unwrap();
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let line = "saved 0 cards, 1 dashboards, 2 collections, 2 fields and 0 tables";
    assert!(stdout.contains(line), "{stdout}");

    let out = dir.path().join("target/metabase-export");
    assert_eq!(saved_data_keys(&out).unwrap(), Vec::<&str>::new());
    let kept = parity_fixture("dashboard.kept.json").unwrap();
    assert_eq!(read_saved(&out, "dashboards/1.json").unwrap(), kept);
    // The link's UUID opens the dashboard on the old server: it is not on
    // the disk in any file, only the flag that there was one.
    for (path, text) in saved_files(&out).unwrap() {
        assert!(
            !text.contains(PUBLIC_UUID),
            "the UUID was saved in {path:?}"
        );
    }
    let fields = read_saved(&out, "fields.json").unwrap();
    let ids: Vec<&Value> = fields
        .as_array()
        .unwrap()
        .iter()
        .map(|f| &f["id"])
        .collect();
    assert_eq!(ids, [&json!(47), &json!(48)]);
}

/// A card whose Field Filters name fields 31 and 32.
fn cards_naming_two_fields() -> Value {
    json!([{"id": 1, "dataset_query": {"type": "native", "native": {
        "query": "SELECT 1 FROM orders WHERE {{a}} AND {{b}}",
        "template-tags": {
            "a": {"type": "dimension", "dimension": ["field", 31, null]},
            "b": {"type": "dimension", "dimension": ["field", 32, null]}}}}}])
}

fn foreign_key_field(id: i64, name: &str, target: i64) -> TestResult<String> {
    let mut field: Value = serde_json::from_str(&raw_field(id, name, "type/Integer"))?;
    field["fk_target_field_id"] = json!(target);
    Ok(field.to_string())
}

#[test]
fn the_field_a_foreign_key_points_at_is_saved_once() {
    // Field 31 points at 50, which no question names, and field 32 at 31,
    // which is already in the list and must not be requested twice.
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = fake_metabase(dir.path()).unwrap();
    fs::write(api.join("card"), cards_naming_two_fields().to_string()).unwrap();
    fs::write(
        api.join("field/31"),
        foreign_key_field(31, "CUSTOMER_ID", 50).unwrap(),
    )
    .unwrap();
    fs::write(
        api.join("field/32"),
        foreign_key_field(32, "PARENT_ID", 31).unwrap(),
    )
    .unwrap();
    fs::write(api.join("field/50"), raw_field(50, "ID", "type/Integer")).unwrap();

    let output = export(&script, dir.path(), "session-secret-4821").unwrap();
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    assert!(output.status.success(), "{stderr}");
    assert!(stdout.contains("3 fields and 0 tables"), "{stdout}");

    let out = dir.path().join("target/metabase-export");
    let fields = read_saved(&out, "fields.json").unwrap();
    let ids: Vec<&Value> = fields
        .as_array()
        .unwrap()
        .iter()
        .map(|f| &f["id"])
        .collect();
    assert_eq!(ids, [&json!(31), &json!(32), &json!(50)]);
    assert_eq!(fields[0]["fk_target_field_id"], json!(50));
    assert_eq!(saved_data_keys(&out).unwrap(), Vec::<&str>::new());
    // Only the fields and tables files are written next to the cards.
    let mut names: Vec<String> = fs::read_dir(&out)
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    let expected = [
        "cards.json",
        "collections.json",
        "dashboards",
        "dashboards.json",
        "databases.json",
        "fields.json",
        "tables.json",
        "viz-keys.json",
    ];
    assert_eq!(names, expected);
}

#[test]
fn a_foreign_key_target_that_fails_to_load_fails_the_export() {
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = fake_metabase(dir.path()).unwrap();
    fs::write(api.join("card"), cards_naming_two_fields().to_string()).unwrap();
    fs::write(
        api.join("field/31"),
        foreign_key_field(31, "CUSTOMER_ID", 99).unwrap(),
    )
    .unwrap();
    fs::write(api.join("field/32"), raw_field(32, "ID", "type/Integer")).unwrap();

    let output = export(&script, dir.path(), "session-secret-4821").unwrap();
    assert!(!output.status.success());
    let out = dir.path().join("target/metabase-export");
    assert!(!out.join("fields.json").exists());
}

/// `GET /api/database` as Metabase sends it: every secret a database holds,
/// each with a value no other field shares, so one leaking anywhere shows.
fn raw_databases() -> Value {
    json!({"total": 4, "data": [
        {"id": 2, "name": "Shop", "engine": "mysql", "is_sample": false,
         "creator_id": 1, "features": ["basic-aggregations"],
         "created_at": "2024-05-01T10:00:00Z", "timezone": "UTC",
         "details": {
            "host": "db.example.com", "port": 3307, "dbname": "shop", "user": "reader",
            "password": "pw-sentinel-7731", "ssl": true,
            "ssl-key-value": "ssl-key-sentinel-1042",
            "ssl-client-key-value": "ssl-client-key-sentinel-5518",
            "ssl-root-cert-value": "ssl-root-sentinel-2290",
            "additional-options": "sessionVariables=opt-sentinel-6604",
            "tunnel-enabled": true, "tunnel-host": "bastion-sentinel.example.com",
            "tunnel-user": "tunnel-user-sentinel-3317",
            "tunnel-pass": "tunnel-pass-sentinel-8826",
            "tunnel-private-key": "tunnel-key-sentinel-9953",
            "tunnel-private-key-passphrase": "tunnel-phrase-sentinel-4471"}},
        {"id": 3, "name": "", "engine": "postgres",
         "details": {"host": "pg.example.com", "port": null, "dbname": "crm",
                     "user": "analyst", "password": "pg-pw-sentinel-1187"}},
        {"id": 4, "name": "Odd", "engine": "mysql",
         "details": {"host": 12, "port": "3306", "ssl": "yes", "tunnel-enabled": 1,
                     "password": "odd-pw-sentinel-6402"}},
        {"id": 5, "name": "Limited", "engine": "h2"}
    ]})
}

/// The secrets `raw_databases` holds.
const DATABASE_SECRETS: [&str; 12] = [
    "pw-sentinel-7731",
    "ssl-key-sentinel-1042",
    "ssl-client-key-sentinel-5518",
    "ssl-root-sentinel-2290",
    "opt-sentinel-6604",
    "bastion-sentinel",
    "tunnel-user-sentinel-3317",
    "tunnel-pass-sentinel-8826",
    "tunnel-key-sentinel-9953",
    "tunnel-phrase-sentinel-4471",
    "pg-pw-sentinel-1187",
    "odd-pw-sentinel-6402",
];

/// Every file the export saved, each with its path.
fn saved_files(out: &Path) -> TestResult<Vec<(PathBuf, String)>> {
    let mut files = Vec::new();
    for entry in fs::read_dir(out)?.chain(fs::read_dir(out.join("dashboards"))?) {
        let path = entry?.path();
        if path.is_file() {
            let text = fs::read_to_string(&path)?;
            files.push((path, text));
        }
    }
    Ok(files)
}

#[test]
fn database_passwords_tunnel_keys_and_ssl_secrets_never_reach_the_export() {
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = fake_metabase(dir.path()).unwrap();
    fs::write(api.join("card"), "[]").unwrap();
    fs::write(api.join("database"), raw_databases().to_string()).unwrap();

    let output = export(&script, dir.path(), "session-secret-4821").unwrap();
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    assert!(output.status.success(), "{stderr}");
    assert!(stdout.contains("plus 4 databases"), "{stdout}");

    let out = dir.path().join("target/metabase-export");
    let saved = read_saved(&out, "databases.json").unwrap();
    // Only the named fields, and ssl and tunnel as true or false: a value of
    // another type reads as false instead of passing through.
    let expected = json!([
        {"id": 2, "name": "Shop", "engine": "mysql", "host": "db.example.com",
         "port": 3307, "dbname": "shop", "user": "reader", "ssl": true, "tunnel": true},
        {"id": 3, "name": "", "engine": "postgres", "host": "pg.example.com",
         "port": null, "dbname": "crm", "user": "analyst", "ssl": false, "tunnel": false},
        {"id": 4, "name": "Odd", "engine": "mysql", "host": null, "port": 3306,
         "dbname": null, "user": null, "ssl": false, "tunnel": false},
        {"id": 5, "name": "Limited", "engine": "h2", "host": null, "port": null,
         "dbname": null, "user": null, "ssl": false, "tunnel": false}
    ]);
    assert_eq!(saved, expected);

    let forbidden = [
        "password",
        "tunnel-pass",
        "tunnel-private-key",
        "ssl-key-value",
        "ssl-client-key-value",
        "ssl-root-cert-value",
        "additional-options",
        "creator_id",
    ];
    for (path, text) in saved_files(&out).unwrap() {
        for needle in forbidden.iter().chain(&DATABASE_SECRETS) {
            assert!(
                !text.contains(needle),
                "{needle} reached {}",
                path.display()
            );
        }
    }
    for text in [&stdout, &stderr] {
        for secret in DATABASE_SECRETS {
            assert!(!text.contains(secret), "{secret} was printed");
        }
    }
}

#[test]
fn the_database_list_reads_as_a_bare_array_too() {
    // Metabase versions before 0.41 answer with the array itself.
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = fake_metabase(dir.path()).unwrap();
    fs::write(api.join("card"), "[]").unwrap();
    let bare = raw_databases()["data"].take();
    fs::write(api.join("database"), bare.to_string()).unwrap();

    let output = export(&script, dir.path(), "session-secret-4821").unwrap();
    assert!(output.status.success());
    let out = dir.path().join("target/metabase-export");
    let saved = read_saved(&out, "databases.json").unwrap();
    let ids: Vec<_> = saved.as_array().unwrap().iter().map(|d| &d["id"]).collect();
    assert_eq!(ids, [2, 3, 4, 5]);
}

#[test]
fn a_database_list_of_the_wrong_shape_fails_the_export() {
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = fake_metabase(dir.path()).unwrap();
    fs::write(api.join("card"), "[]").unwrap();
    fs::write(api.join("database"), r#"{"data": "oops"}"#).unwrap();
    let output = export(&script, dir.path(), "session-secret-4821").unwrap();
    assert!(!output.status.success());
    let out = dir.path().join("target/metabase-export");
    assert!(!out.join("databases.json").exists());
}

#[test]
fn the_columns_of_each_table_a_question_reads_are_saved_with_four_keys_and_no_hidden_kinds() {
    let dir = tempfile::tempdir().unwrap();
    let script = copy_script(dir.path()).unwrap();
    let api = fake_metabase(dir.path()).unwrap();
    // Question 3 reads table 10 and joins table 11.
    let query = json!({"source-table": 10, "joins": [{"source-table": 11, "alias": "P"}]});
    let cards =
        json!([{"id": 3, "dataset_query": {"type": "query", "database": 2, "query": query}}]);
    fs::write(api.join("card"), cards.to_string()).unwrap();
    for (id, name) in [(10, "ORDERS"), (11, "PRODUCTS")] {
        fs::write(api.join(format!("table/{id}")), raw_table(id, name)).unwrap();
    }
    let output = export(&script, dir.path(), "session-secret-4821").unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let out = dir.path().join("target/metabase-export");
    let fields = read_saved(&out, "fields.json").unwrap();
    let ids: Vec<i64> = fields
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|f| f["id"].as_i64())
        .collect();
    // The sensitive (x01) and retired (x02) columns are not saved.
    assert_eq!(ids, [1000, 1003, 1100, 1103]);
    for field in fields.as_array().unwrap() {
        let mut keys: Vec<&String> = field.as_object().unwrap().keys().collect();
        keys.sort();
        assert_eq!(keys, ["base_type", "id", "name", "table_id"]);
    }
    assert_eq!(fields[2]["table_id"], json!(11));
    let saved = fs::read_to_string(out.join("fields.json")).unwrap();
    for leaked in ["SECRET", "OLD", "private note", "fingerprint", "Shown"] {
        assert!(!saved.contains(leaked), "{leaked} was saved");
    }
}

/// What the filter writes for a raw dashboard, as the script's `jq` call does.
fn filtered_dashboard(raw: &Value) -> TestResult<Value> {
    let filter = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../scripts/metabase-export.jq");
    let mut jq = Command::new("jq")
        .args(["--arg", "kind", "dashboard", "--from-file"])
        .arg(filter)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .spawn()?;
    std::io::Write::write_all(
        &mut jq.stdin.take().ok_or("no stdin")?,
        raw.to_string().as_bytes(),
    )?;
    let output = jq.wait_with_output()?;
    assert!(output.status.success());
    Ok(serde_json::from_slice(&output.stdout)?)
}

#[test]
fn a_public_link_is_kept_as_a_flag_and_never_as_its_uuid() {
    let with = |extra: Value| {
        let mut raw = json!({"id": 4, "name": "Ops"});
        raw.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        filtered_dashboard(&raw).unwrap()
    };
    let linked = with(json!({"public_uuid": PUBLIC_UUID, "enable_embedding": true}));
    assert_eq!(linked["has_public_link"], json!(true));
    assert_eq!(linked["enable_embedding"], json!(true));
    assert!(!linked.to_string().contains(PUBLIC_UUID));
    // Nothing, null and an empty string are all "no link"; a dashboard
    // always gets both flags, so a reader never has to guess a missing one.
    for none in [
        json!({}),
        json!({"public_uuid": null}),
        json!({"public_uuid": ""}),
    ] {
        let kept = with(none);
        assert_eq!(kept["has_public_link"], json!(false));
        assert_eq!(kept["enable_embedding"], json!(false));
    }
    let off = with(json!({"enable_embedding": false, "embedding_params": {"x": "locked"}}));
    assert_eq!(off["enable_embedding"], json!(false));
    assert!(off.get("embedding_params").is_none());
}
