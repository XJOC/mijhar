//! The builder's shared cases against the translator. Every case's SQL goes
//! through the engine's template and guard; every case that has a Metabase
//! question beside it must get from the translator the definition the case
//! holds (the rows are compared on a real server by the `live-db` test).

use bi_engine::guard;
use bi_engine::template;
use bi_store::builder::validate;

use super::cases_fixtures::{
    Case, Entry, Given, canonical, case_filters, cases, entries, translate, translated_filters,
};

/// The cases that cannot have a Metabase question: the translator does not
/// write a week, and Metabase does not group a calculation by a unit.
const WITHOUT_QUESTION: [&str; 2] = [
    "breakdown by week",
    "a computed column in a breakdown, with a bucket",
];

/// The questions whose filters the translator cannot write as the case does:
/// a range always has both ends there.
const SAME_ROWS_ONLY: [&str; 3] = [
    "filter_range with a start only",
    "filter_range with an end only",
    "fixed conditions come before filter blocks, in order",
];

fn render_and_guard(sql: &str, filters: &[Given], what: &str) {
    let variables: Vec<_> = filters.iter().map(Given::variable).collect();
    let rendered = template::render(sql, &variables)
        .unwrap_or_else(|e| panic!("{what}: the template refused: {e:?}\n{sql}"));
    guard::check(&rendered.sql, "shop")
        .unwrap_or_else(|e| panic!("{what}: the guard refused: {e:?}\n{}", rendered.sql));
}

fn entry_of<'a>(entries: &'a [Entry], case: &Case) -> Option<&'a Entry> {
    entries.iter().find(|e| e.case == case.name)
}

#[test]
fn every_case_passes_the_template_and_the_guard_with_empty_and_filled_filters() {
    let cases = cases();
    assert_eq!(cases.len(), 73);
    let entries = entries();
    let mut filled = 0;
    for case in &cases {
        validate(&case.def).unwrap_or_else(|e| panic!("{}: {e}", case.name));
        let fill = entry_of(&entries, case).and_then(|e| e.fill.as_deref());
        render_and_guard(&case.sql, &case_filters(case, None), &case.name);
        render_and_guard(
            &case.sql,
            &case_filters(case, Some(fill.unwrap_or(&[]))),
            &case.name,
        );
        filled += usize::from(!case.filters.is_empty());
    }
    assert_eq!(filled, 8);
}

#[test]
fn the_values_a_question_gives_its_filters_line_up_with_the_filters() {
    let cases = cases();
    for entry in entries() {
        let case = cases.iter().find(|c| c.name == entry.case).unwrap();
        let fill = entry.fill.as_deref().map_or(0, <[_]>::len);
        assert_eq!(fill, case.filters.len(), "{}", entry.case);
        let translated = translate(&entry);
        let ours = entry.fill_translated.as_deref().map_or(fill, <[_]>::len);
        assert_eq!(ours, translated.variables.len(), "{}", entry.case);
    }
}

#[test]
fn a_question_stands_beside_every_case_but_two() {
    let cases = cases();
    let entries = entries();
    let alone: Vec<&str> = cases
        .iter()
        .filter(|c| entry_of(&entries, c).is_none())
        .map(|c| c.name.as_str())
        .collect();
    assert_eq!(alone, WITHOUT_QUESTION);
    assert_eq!(entries.len(), cases.len() - WITHOUT_QUESTION.len());
    for entry in &entries {
        let found = cases.iter().filter(|c| c.name == entry.case).count();
        assert_eq!(found, 1, "{}", entry.case);
    }
    let rows_only: Vec<&str> = entries
        .iter()
        .filter(|e| !e.same_definition)
        .map(|e| e.case.as_str())
        .collect();
    assert_eq!(rows_only, SAME_ROWS_ONLY);
}

#[test]
fn the_translator_writes_the_definition_of_each_case_that_it_can() {
    let cases = cases();
    let mut compared = 0;
    for entry in entries().iter().filter(|e| e.same_definition) {
        let case = cases.iter().find(|c| c.name == entry.case).unwrap();
        let translated = translate(entry);
        let written = translated
            .definition
            .as_ref()
            .unwrap_or_else(|why| panic!("{}: no definition: {why}", case.name));
        assert_eq!(canonical(written), canonical(&case.def), "{}", case.name);
        // Both sides take the same filters, by position.
        let ours = translated_filters(&translated, None).len();
        let theirs = case_filters(case, None).len();
        assert_eq!(ours, theirs, "{}", case.name);
        compared += 1;
    }
    assert_eq!(compared, 68);
}

#[test]
fn a_case_the_translator_cannot_write_exactly_still_gets_a_definition_that_fits() {
    let cases = cases();
    for entry in entries().iter().filter(|e| !e.same_definition) {
        let translated = translate(entry);
        let written = translated
            .definition
            .as_ref()
            .unwrap_or_else(|why| panic!("{}: no definition: {why}", entry.case));
        let case = cases.iter().find(|c| c.name == entry.case).unwrap();
        assert_ne!(canonical(written), canonical(&case.def), "{}", entry.case);
    }
}
