//! Where a dashboard filter's values come from. A fixed list the owner
//! typed in Metabase becomes `allowed_values`; a text filter that reads one
//! column's values becomes a `values_query` on that column.

use std::collections::HashSet;

use bi_store::json_fields::{DashboardFilter, FilterKind, ValuesQuery};
use serde_json::Value;

use crate::export::Parameter;
use crate::tags::Column;

/// Why a filter that lists values got no query. Rendered by `report.rs`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ValuesSkip {
    /// No Field Filter binds it to a column.
    NoColumn,
    /// Its cards bind it to different columns, or to the same name in
    /// different projects.
    SeveralColumns,
    /// The table or column name holds a backtick, which cannot be quoted.
    Backtick,
    /// Its values come from a question, which is not moved.
    CardSource,
}

/// What the filter is bound to across every card that uses it.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub(crate) enum Source {
    #[default]
    Unseen,
    Unbound,
    /// The project of the card and the column it compares.
    One(i64, Column),
    Mixed,
}

impl Source {
    /// One more card using the filter, bound to `column` or to none.
    pub(crate) fn see(&mut self, project_id: i64, column: Option<&Column>) {
        *self = match (std::mem::take(self), column) {
            (Self::Unseen, Some(column)) => Self::One(project_id, column.clone()),
            (Self::Unseen | Self::Unbound, None) => Self::Unbound,
            (Self::One(id, seen), Some(column)) if id == project_id && seen == *column => {
                Self::One(id, seen)
            }
            _ => Self::Mixed,
        };
    }
}

/// What the import read about values and did not move.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct ValueNotes {
    /// Filters whose Metabase default was not moved.
    pub(crate) defaults: Vec<String>,
    pub(crate) applied: Vec<String>,
    pub(crate) left_out: Vec<(String, ValuesSkip)>,
}

/// Sets what `parameter` says about the values of `filter`.
pub(crate) fn apply(
    filter: &mut DashboardFilter,
    parameter: &Parameter,
    source: &Source,
    notes: &mut ValueNotes,
) {
    if parameter.is_multi_select == Some(false) {
        filter.multiple = false;
    }
    match parameter.values_source_type.as_deref() {
        Some("static-list") => filter.allowed_values = static_list(&parameter.values_source_config),
        Some(_) => notes
            .left_out
            .push((filter.label.clone(), ValuesSkip::CardSource)),
        None if parameter.values_query_type.as_deref() == Some("list")
            && filter.kind == FilterKind::Text =>
        {
            match query(source) {
                Ok(query) => filter.values_query = Some(query),
                Err(skip) => notes.left_out.push((filter.label.clone(), skip)),
            }
        }
        None => {}
    }
}

/// The value of each entry, never its label. Metabase writes an entry as
/// text or as a list whose first item is the value.
fn static_list(config: &Value) -> Vec<String> {
    let Some(items) = config.get("values").and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut seen = HashSet::new();
    items
        .iter()
        .filter_map(|item| match item {
            Value::Array(parts) => text(parts.first()?),
            other => text(other),
        })
        .filter(|value| !value.is_empty() && seen.insert(value.clone()))
        .collect()
}

pub(crate) fn text(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Number(number) => Some(number.to_string()),
        _ => None,
    }
}

/// One query over one column: no `LIMIT`, since the server cuts the list
/// at 1000 rows and says so.
fn query(source: &Source) -> Result<ValuesQuery, ValuesSkip> {
    match source {
        Source::One(project_id, column) => {
            if column.table.contains('`') || column.name.contains('`') {
                return Err(ValuesSkip::Backtick);
            }
            let (table, name) = (&column.table, &column.name);
            Ok(ValuesQuery {
                project_id: *project_id,
                sql: format!(
                    "SELECT DISTINCT `{name}` FROM `{table}` WHERE `{name}` IS NOT NULL \
                     ORDER BY `{name}`"
                ),
            })
        }
        Source::Mixed => Err(ValuesSkip::SeveralColumns),
        Source::Unseen | Source::Unbound => Err(ValuesSkip::NoColumn),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn filter(kind: FilterKind) -> DashboardFilter {
        DashboardFilter {
            name: "status".to_owned(),
            label: "Status".to_owned(),
            kind,
            multiple: kind == FilterKind::Text,
            allowed_values: Vec::new(),
            default_values: Vec::new(),
            values_query: None,
            range_to: None,
            depends_on: None,
        }
    }

    fn parameter(extra: Value) -> Parameter {
        let mut base = json!({"id": "p", "name": "Status"});
        base.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        serde_json::from_value(base).unwrap()
    }

    fn column(table: &str, name: &str) -> Column {
        Column {
            table: table.to_owned(),
            name: name.to_owned(),
        }
    }

    fn bound(project: i64, table: &str, name: &str) -> Source {
        Source::One(project, column(table, name))
    }

    fn run(kind: FilterKind, extra: Value, source: Source) -> (DashboardFilter, ValueNotes) {
        let mut filter = filter(kind);
        let mut notes = ValueNotes::default();
        let p = parameter(extra);
        apply(&mut filter, &p, &source, &mut notes);
        crate::filter_defaults::apply(
            std::slice::from_ref(&p),
            &[crate::filter_defaults::Binding::new(Some(&p), None)],
            std::slice::from_mut(&mut filter),
            &mut notes,
        );
        (filter, notes)
    }

    fn list() -> Value {
        json!({"values_query_type": "list"})
    }

    #[test]
    fn a_static_list_keeps_the_values_in_both_shapes() {
        let config = json!({"values_source_type": "static-list", "values_source_config": {
            "values": [["open"], ["paid", "Paid"], "closed", ["open"], [""], 7, [null]]}});
        let (filter, notes) = run(FilterKind::Text, config, Source::Unseen);
        assert_eq!(filter.allowed_values, ["open", "paid", "closed", "7"]);
        assert_eq!(filter.values_query, None);
        assert_eq!(notes, ValueNotes::default());
    }

    #[test]
    fn a_list_filter_on_one_column_reads_its_distinct_values() {
        let (filter, notes) = run(FilterKind::Text, list(), bound(2, "orders", "status"));
        let query = filter.values_query.unwrap();
        assert_eq!(query.project_id, 2);
        assert_eq!(
            query.sql,
            "SELECT DISTINCT `status` FROM `orders` WHERE `status` IS NOT NULL ORDER BY `status`"
        );
        assert!(filter.allowed_values.is_empty() && notes.left_out.is_empty());
    }

    #[test]
    fn a_filter_bound_to_two_columns_or_none_gets_no_query() {
        let cases = [
            (Source::Mixed, ValuesSkip::SeveralColumns),
            (Source::Unbound, ValuesSkip::NoColumn),
            (bound(1, "orders", "bad`name"), ValuesSkip::Backtick),
            (bound(1, "or`ders", "status"), ValuesSkip::Backtick),
        ];
        for (source, skip) in cases {
            let (filter, notes) = run(FilterKind::Text, list(), source);
            assert_eq!(filter.values_query, None);
            assert_eq!(notes.left_out, [("Status".to_owned(), skip)]);
        }
    }

    #[test]
    fn two_cards_on_one_column_stay_bound_and_two_columns_do_not() {
        let mut source = Source::default();
        source.see(1, Some(&column("orders", "status")));
        source.see(1, Some(&column("orders", "status")));
        assert_eq!(source, bound(1, "orders", "status"));
        let mut other_column = source.clone();
        other_column.see(1, Some(&column("orders", "state")));
        assert_eq!(other_column, Source::Mixed);
        let mut other_project = source.clone();
        other_project.see(2, Some(&column("orders", "status")));
        assert_eq!(other_project, Source::Mixed);
        let mut unbound = source;
        unbound.see(1, None);
        assert_eq!(unbound, Source::Mixed);
    }

    #[test]
    fn only_a_text_filter_without_a_source_takes_a_query() {
        let (date, _) = run(FilterKind::Date, list(), bound(1, "orders", "day"));
        assert_eq!(date.values_query, None);
        let (none, _) = run(
            FilterKind::Text,
            json!({"values_query_type": "search"}),
            Source::Unseen,
        );
        assert_eq!(none.values_query, None);
        let card = json!({"values_source_type": "card", "values_query_type": "list"});
        let (filter, notes) = run(FilterKind::Text, card, bound(1, "orders", "status"));
        assert_eq!(filter.values_query, None);
        assert_eq!(
            notes.left_out,
            [("Status".to_owned(), ValuesSkip::CardSource)]
        );
    }

    #[test]
    fn a_single_select_filter_takes_one_value_and_a_default_is_reported() {
        let (single, notes) = run(
            FilterKind::Text,
            json!({"isMultiSelect": false, "default": ["paid"]}),
            Source::Unseen,
        );
        assert!(!single.multiple);
        assert_eq!(notes.defaults, ["Status"]);
        let (multi, notes) = run(
            FilterKind::Text,
            json!({"isMultiSelect": true, "default": null}),
            Source::Unseen,
        );
        assert!(multi.multiple);
        assert!(notes.defaults.is_empty());
        let (untouched, _) = run(FilterKind::Text, json!({}), Source::Unseen);
        assert!(untouched.multiple);
    }
}
