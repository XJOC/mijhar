//! Filter values sent with a run, checked against the filters the dashboard
//! defines before they reach the template.

use std::collections::{BTreeMap, HashSet};

use bi_engine::template::{VarKind, Variable};
use bi_store::json_fields::{DashboardFilter, FilterKind};

use crate::error::AppError;
use crate::routes::input::not_blank;

/// Values by filter name, as the client sends them. Ordered, so equal values
/// always make the same cache key.
pub type FilterValues = BTreeMap<String, Vec<String>>;

const NO_VALUES: &[String] = &[];

/// The query parameter that names the open tab of a dashboard. A filter's
/// values travel in the same URL under its name, so that name is taken.
const TAB_PARAM: &str = "tab";

/// Filter values reach the query by name, so a blank or repeated name is the
/// caller's mistake. `bi-store` refuses a repeat too, but as a conflict. The
/// name is compared as it is written in the link, so `Tab` and `tabs` are
/// fine.
pub fn names_are_valid(filters: &[DashboardFilter]) -> bool {
    let mut names = HashSet::new();
    filters.iter().all(|filter| {
        not_blank(&filter.name) && filter.name != TAB_PARAM && names.insert(filter.name.as_str())
    })
}

/// A values query has SQL, and a filter takes its values from one source: a
/// fixed list or a query, not both.
pub fn values_queries_are_valid(filters: &[DashboardFilter]) -> bool {
    filters.iter().all(|filter| {
        filter
            .values_query
            .as_ref()
            .is_none_or(|query| not_blank(&query.sql) && filter.allowed_values.is_empty())
    })
}

/// One template variable per defined filter; a filter the client left out has
/// no value. A name the dashboard does not define, or a value outside a
/// filter's `allowed_values`, is refused.
pub fn variables<'a>(
    defined: &'a [DashboardFilter],
    values: &'a FilterValues,
) -> Result<Vec<Variable<'a>>, AppError> {
    if values
        .keys()
        .any(|name| !defined.iter().any(|filter| filter.name == *name))
    {
        return Err(AppError::InvalidInput);
    }
    defined
        .iter()
        .map(|filter| {
            let values = values.get(&filter.name).map_or(NO_VALUES, Vec::as_slice);
            let allowed = |value: &String| {
                value.is_empty()
                    || filter.allowed_values.is_empty()
                    || filter.allowed_values.contains(value)
            };
            if !values.iter().all(allowed) {
                return Err(AppError::InvalidInput);
            }
            Ok(Variable {
                name: &filter.name,
                kind: var_kind(filter.kind),
                multiple: filter.multiple,
                values,
            })
        })
        .collect()
}

fn var_kind(kind: FilterKind) -> VarKind {
    match kind {
        FilterKind::Text => VarKind::Text,
        FilterKind::Number => VarKind::Number,
        FilterKind::Date => VarKind::Date,
    }
}

#[cfg(test)]
mod tests {
    use bi_store::json_fields::ValuesQuery;

    use super::*;

    fn filter(name: &str, allowed: &[&str]) -> DashboardFilter {
        DashboardFilter {
            name: name.to_owned(),
            label: name.to_owned(),
            kind: FilterKind::Text,
            multiple: true,
            allowed_values: allowed.iter().map(|v| (*v).to_owned()).collect(),
            values_query: None,
        }
    }

    fn values(pairs: &[(&str, &[&str])]) -> FilterValues {
        pairs
            .iter()
            .map(|(name, vals)| {
                let vals = vals.iter().map(|v| (*v).to_owned()).collect();
                ((*name).to_owned(), vals)
            })
            .collect()
    }

    #[test]
    fn names_must_be_present_and_unique() {
        assert!(names_are_valid(&[filter("a", &[]), filter("b", &[])]));
        assert!(!names_are_valid(&[filter("a", &[]), filter("a", &[])]));
        assert!(!names_are_valid(&[filter(" ", &[])]));
    }

    #[test]
    fn the_tab_name_is_reserved_for_the_link() {
        assert!(!names_are_valid(&[filter("tab", &[])]));
        assert!(names_are_valid(&[filter("tabs", &[]), filter("Tab", &[])]));
        assert!(names_are_valid(&[filter(" tab", &[])]));
    }

    #[test]
    fn a_values_query_needs_sql_and_excludes_a_fixed_list() {
        let with = |sql: &str, allowed: &[&str]| DashboardFilter {
            values_query: Some(ValuesQuery {
                project_id: 1,
                sql: sql.to_owned(),
            }),
            ..filter("a", allowed)
        };
        assert!(values_queries_are_valid(&[
            filter("a", &["x"]),
            with("SELECT 1", &[])
        ]));
        assert!(!values_queries_are_valid(&[with(" \n", &[])]));
        assert!(!values_queries_are_valid(&[with("SELECT 1", &["x"])]));
    }

    #[test]
    fn every_defined_filter_becomes_a_variable() {
        let defined = [filter("city", &[]), filter("day", &[])];
        let sent = values(&[("city", &["Riyadh", "Jeddah"])]);
        let vars = variables(&defined, &sent).unwrap();
        assert_eq!(vars.len(), 2);
        assert_eq!((vars[0].name, vars[0].values.len()), ("city", 2));
        assert_eq!((vars[1].name, vars[1].values.len()), ("day", 0));
    }

    #[test]
    fn a_name_the_dashboard_does_not_define_is_refused() {
        let defined = [filter("city", &[])];
        let sent = values(&[("country", &["SA"])]);
        assert!(matches!(
            variables(&defined, &sent),
            Err(AppError::InvalidInput)
        ));
    }

    #[test]
    fn allowed_values_bound_what_may_be_sent() {
        let defined = [filter("city", &["Riyadh"])];
        assert!(variables(&defined, &values(&[("city", &["Riyadh", ""])])).is_ok());
        assert!(matches!(
            variables(&defined, &values(&[("city", &["Dammam"])])),
            Err(AppError::InvalidInput)
        ));
    }
}
