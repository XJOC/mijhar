//! Runs the `metabase_risk` example's analysis on a small hand-made export,
//! as Metabase sends it and after `scripts/metabase-export.jq` filters it.

#[path = "../examples/metabase_risk/analysis.rs"]
mod analysis;
#[path = "../examples/metabase_risk/census.rs"]
mod census;
#[path = "../examples/metabase_risk/gui.rs"]
mod gui;
#[path = "../examples/metabase_risk/mbql.rs"]
mod mbql;
#[path = "../examples/metabase_risk/parity.rs"]
mod parity;
#[path = "../examples/metabase_risk/scope.rs"]
mod scope;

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
        "tables.json",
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
            Some("tables.json") => "tables",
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
    let text = report.to_string();

    // Cards 1 to 8 use the older `type`/`native` shape, cards 9 to 14 the
    // MBQL 5 `stages` shape. Cards 15 to 26 are builder questions, whose
    // own sections have their own tests.
    let expected = analysis::Report {
        cards: 26,
        sql: 8,
        sql_with_stages: 1,
        gui: 14,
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
        parity: parity::Parity::default(),
    };
    let without_parity = analysis::Report {
        parity: parity::Parity::default(),
        ..report
    };
    assert_eq!(without_parity, expected);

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

/// The builder questions of the hand-made export, cards 15 to 26: one per
/// builder scope case, a question with two joins, one with an implicit
/// join, one in the older shape, field 8 missing from `fields.json` and
/// table 3 from `tables.json`.
const GUI_SECTIONS: &str = "\
gui questions: 14
  in a dashboard: 2
  by stage count:
    1: 13
    2: 1
    3 or more: 0
  by source:
    table: 12
    question: 1
    model: 1
    card not in cards.json: 0
    other: 0
  with a join: 1
    with more than one join: 1
    joins by strategy:
      inner-join: 1
      left-join: 1
  with an implicit join (source-field): 1
  operators in filters (uses):
    =: 2
    >: 2
    and: 2
    segment: 1
    time-interval: 1
  operators in aggregations (uses):
    avg: 1
    count: 6
    distinct: 1
    metric: 1
    sum: 2
  operators in expressions (uses):
    +: 1
  breakouts:
    by temporal unit:
      month: 2
      quarter: 1
    binned: 1
    plain: 3
  with order-by: 1
  with a row limit: 1
  with chosen columns (fields): 2
  with a segment: 1
  with a metric: 1
  fields not in fields.json: 1 of 6
  tables not in tables.json: 1 of 3
builder scope (plan 2.15): 5 of 14 in scope
  out of scope by first reason:
    built on a question or model: 2
    more than one stage: 1
    aggregation outside count, sum, avg, min, max: 1
      distinct: 1
    binning: 1
    segment or metric: 2
    temporal unit outside day, week, month, year: 1
      quarter: 1
    unknown clause: 1
      page: 1
";

#[test]
fn prints_builder_question_counts_and_scope_without_names_or_values() {
    let text = analysis::analyze(&fixture_dir()).unwrap().to_string();
    assert!(text.contains(GUI_SECTIONS), "{text}");
    // Names, and the filter value the question's author typed, stay on the
    // owner's machine.
    for word in [
        "revenue",
        "gold-tier-7710",
        "total with fee",
        "customer",
        "regions",
        "created_at",
    ] {
        assert!(!text.contains(word), "{word} printed:\n{text}");
    }
}

#[test]
fn an_export_without_tables_json_says_the_builder_sections_are_missing() {
    let scratch = Scratch(
        Path::new(env!("CARGO_TARGET_TMPDIR"))
            .join(format!("metabase-no-tables-{}", std::process::id())),
    );
    filter_export(&fixture_dir(), &scratch.0).unwrap();
    fs::remove_file(scratch.0.join("tables.json")).unwrap();

    let text = analysis::analyze(&scratch.0).unwrap().to_string();
    let missing = "\ngui questions and builder scope: tables.json missing, \
                   run scripts/metabase-export.sh again\n";
    assert!(text.contains(missing), "{text}");
    assert!(!text.contains("\ngui questions: 14"), "{text}");
    assert!(text.contains("  gui questions: 14\n"), "{text}");
}
