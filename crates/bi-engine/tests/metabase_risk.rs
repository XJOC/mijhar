//! Runs the `metabase_risk` example's analysis on a small hand-made export.

#[path = "../examples/metabase_risk/analysis.rs"]
mod analysis;

use std::collections::BTreeMap;
use std::path::Path;

#[test]
fn reports_hand_made_export() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/metabase-export");
    let report = analysis::analyze(&dir).unwrap();

    let expected = analysis::Report {
        cards: 8,
        sql: 6,
        gui: 1,
        unrecognized: 1,
        rejected: BTreeMap::from([
            ("sql_unsupported", 1),
            ("template_nested_block", 1),
            ("template_undefined_variable", 1),
            ("template_variable_in_string", 1),
        ]),
        field_filter_questions: 1,
        dashboards: 2,
        dashboard_filters: 3,
        mapped_filters: 2,
    };
    assert_eq!(report, expected);

    let text = report.to_string();
    assert!(text.contains("sql rejected: 4 of 6 (66.7%)"), "{text}");
    assert!(
        text.contains("  template_nested_block: 1 (16.7%)"),
        "{text}"
    );
    assert!(
        text.contains("  template_variable_in_string: 1 (16.7%)"),
        "{text}"
    );
    assert!(
        text.contains("dashboard filters: 3 (2 mapped to cards)"),
        "{text}"
    );
}
