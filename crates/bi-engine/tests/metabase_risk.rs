//! Runs the `metabase_risk` example's analysis on a small hand-made export,
//! as Metabase sends it and after `scripts/metabase-export.jq` filters it.

#[path = "../examples/metabase_risk/analysis.rs"]
mod analysis;
#[path = "../examples/metabase_risk/census.rs"]
mod census;

use std::collections::BTreeMap;
use std::error::Error;
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// Fields the hand-made export carries that the filter has to drop: data
/// statistics, hints at a column's values, user emails and a variable's
/// default value.
const SENSITIVE: [&str; 7] = [
    "\"result_metadata\"",
    "\"fingerprint\"",
    "\"has_field_values\"",
    "\"creator\"",
    "\"last-edit-info\"",
    "@example.com",
    "vip-customer-9431",
];

fn fixture_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/metabase-export")
}

/// A folder under Cargo's scratch space for integration tests, removed on
/// drop. bi-engine has no `tempfile` dev-dependency.
struct Scratch(PathBuf);

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Every JSON file of an export folder, relative to it.
fn export_files(dir: &Path) -> Result<Vec<PathBuf>, Box<dyn Error>> {
    let mut files: Vec<PathBuf> = [
        "cards.json",
        "dashboards.json",
        "collections.json",
        "fields.json",
    ]
    .into_iter()
    .map(PathBuf::from)
    .filter(|name| dir.join(name).exists())
    .collect();
    for entry in fs::read_dir(dir.join("dashboards"))? {
        files.push(Path::new("dashboards").join(entry?.file_name()));
    }
    Ok(files)
}

/// Writes `from` into `to` file by file through the filter, with the kind
/// the export script passes for each file.
fn filter_export(from: &Path, to: &Path) -> Result<(), Box<dyn Error>> {
    let filter = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../scripts/metabase-export.jq");
    fs::create_dir_all(to.join("dashboards"))?;
    for name in export_files(from)? {
        let kind = match name.to_str() {
            Some("cards.json") => "cards",
            Some("dashboards.json") => "dashboards",
            Some("collections.json") => "collections",
            Some("fields.json") => "fields",
            _ => "dashboard",
        };
        let output = Command::new("jq")
            .args(["--arg", "kind", kind, "--from-file"])
            .arg(&filter)
            .stdin(File::open(from.join(&name))?)
            .stdout(File::create(to.join(&name))?)
            .stderr(Stdio::piped())
            .output()?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("jq failed on {}: {stderr}", name.display()).into());
        }
    }
    Ok(())
}

/// The sensitive fields found in any file of an export folder.
fn sensitive_fields(dir: &Path) -> Result<Vec<&'static str>, Box<dyn Error>> {
    let mut text = String::new();
    for name in export_files(dir)? {
        text.push_str(&fs::read_to_string(dir.join(name))?);
    }
    Ok(SENSITIVE
        .into_iter()
        .filter(|field| text.contains(field))
        .collect())
}

/// The Field Filters of cards 3 and 10, which both dashboards map.
fn fixture_field_filters() -> census::FieldFilters {
    census::FieldFilters {
        questions: 2,
        questions_with_several: 1,
        variables: 4,
        mapped: 2,
        by_widget: BTreeMap::from([
            ("category".to_owned(), 1),
            ("date/all-options".to_owned(), 2),
            ("string/=".to_owned(), 1),
        ]),
        by_field_type: Some(BTreeMap::from([
            ("type/Date".to_owned(), 1),
            ("type/DateTime".to_owned(), 1),
            ("type/Text".to_owned(), 1),
        ])),
        without_field: 1,
        named_by_column: 1,
    }
}

#[test]
fn reports_hand_made_export() {
    let report = analysis::analyze(&fixture_dir()).unwrap();

    // Cards 1 to 8 use the older `type`/`native` shape, cards 9 to 14 the
    // MBQL 5 `stages` shape.
    let expected = analysis::Report {
        cards: 14,
        sql: 8,
        sql_with_stages: 1,
        gui: 2,
        unrecognized: 3,
        rejected: BTreeMap::from([
            ("sql_unsupported", 1),
            ("template_nested_block", 1),
            ("template_undefined_variable", 2),
            ("template_variable_in_string", 1),
        ]),
        field_filters: fixture_field_filters(),
        dashboards: 2,
        dashboard_filters: 3,
        mapped_filters: 2,
    };
    assert_eq!(report, expected);

    let text = report.to_string();
    assert!(text.contains("  sql with later stages: 1\n"), "{text}");
    assert!(text.contains("sql rejected: 5 of 8 (62.5%)"), "{text}");
    assert!(
        text.contains("  template_nested_block: 1 (12.5%)"),
        "{text}"
    );
    assert!(
        text.contains("  template_undefined_variable: 2 (25.0%)"),
        "{text}"
    );
    assert!(
        text.contains("dashboard filters: 3 (2 mapped to cards)"),
        "{text}"
    );
}

#[test]
fn prints_field_filter_counts_without_names() {
    let text = analysis::analyze(&fixture_dir()).unwrap().to_string();
    let field_filters = "\
field filter questions: 2
  with more than one: 1
field filter variables: 4
  mapped to a dashboard filter: 2
  by widget type:
    category: 1
    date/all-options: 2
    string/=: 1
  by field type:
    type/Date: 1
    type/DateTime: 1
    type/Text: 1
  without a known field: 1
    named by column instead of id: 1
";
    assert!(text.contains(field_filters), "{text}");
    // Table, column and question names stay on the owner's machine.
    for name in ["orders", "created_at", "created_on", "region"] {
        assert!(!text.contains(name), "{name} printed:\n{text}");
    }
}

#[test]
fn an_export_without_fields_json_still_reports_and_says_it_is_missing() {
    let scratch = Scratch(
        Path::new(env!("CARGO_TARGET_TMPDIR"))
            .join(format!("metabase-no-fields-{}", std::process::id())),
    );
    filter_export(&fixture_dir(), &scratch.0).unwrap();
    fs::remove_file(scratch.0.join("fields.json")).unwrap();

    let report = analysis::analyze(&scratch.0).unwrap();
    let field_filters = &report.field_filters;
    assert_eq!(field_filters.variables, 4);
    assert_eq!(field_filters.by_field_type, None);
    assert_eq!(field_filters.without_field, 4);
    assert_eq!(field_filters.named_by_column, 1);

    let text = report.to_string();
    assert!(
        text.contains(
            "  by field type: fields.json missing, run scripts/metabase-export.sh again\n"
        ),
        "{text}"
    );
    assert!(text.contains("sql rejected: 5 of 8 (62.5%)"), "{text}");
}

#[test]
fn the_filtered_export_drops_sensitive_fields_and_reports_the_same() {
    let scratch = Scratch(
        Path::new(env!("CARGO_TARGET_TMPDIR"))
            .join(format!("metabase-filter-{}", std::process::id())),
    );
    let raw = fixture_dir();
    filter_export(&raw, &scratch.0).unwrap();

    // The raw export has every field, so an empty list below means the
    // filter dropped them rather than the fixture lacking them.
    assert_eq!(sensitive_fields(&raw).unwrap(), SENSITIVE);
    assert!(sensitive_fields(&scratch.0).unwrap().is_empty());

    let before = analysis::analyze(&raw).unwrap().to_string();
    let after = analysis::analyze(&scratch.0).unwrap().to_string();
    assert_eq!(after, before);
}
