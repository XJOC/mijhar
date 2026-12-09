//! Filter values sent with a run, checked against the filters the dashboard
//! defines before they reach the template.

use std::collections::{BTreeMap, HashSet};

use bi_engine::template::{VarKind, Variable};
use bi_store::json_fields::{DashboardFilter, FilterKind};

use sqlx::types::chrono::NaiveDateTime;

use crate::dates::{self, UtcOffset};
use crate::error::AppError;
use crate::routes::input::not_blank;
use crate::state::AppState;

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

/// A period is two `date` filters that the viewer sees as one chip. Only one
/// pair may exist on a dashboard, and both halves take one plain date: a list
/// of allowed values, a values query or several values would not fit a chip
/// of two dates. The second half is a plain filter, so a chain of three
/// cannot form.
pub fn pairing_is_valid(filters: &[DashboardFilter]) -> bool {
    let mut pairs = filters.iter().filter(|filter| filter.range_to.is_some());
    let Some(start) = pairs.next() else {
        return true;
    };
    if pairs.next().is_some() {
        return false;
    }
    let is_half = |filter: &DashboardFilter| {
        filter.kind == FilterKind::Date
            && !filter.multiple
            && filter.allowed_values.is_empty()
            && filter.values_query.is_none()
    };
    let end = filters
        .iter()
        .find(|filter| Some(&filter.name) == start.range_to.as_ref());
    end.is_some_and(|end| end.name != start.name && end.range_to.is_none() && is_half(end))
        && is_half(start)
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

/// `values` with every relative date (`@day:N`, `@month:N`, `@month_end:N`) replaced by the
/// date it means at `now`. Only a `date` filter may hold one, and it must be
/// well formed: anything else is the caller's mistake. Values that are not
/// relative, and filters this dashboard does not define, pass through; the
/// next step, `variables`, judges them.
pub fn resolve_relative(
    defined: &[DashboardFilter],
    values: &FilterValues,
    now: NaiveDateTime,
    offset: UtcOffset,
) -> Result<FilterValues, AppError> {
    let mut resolved = FilterValues::new();
    for (name, list) in values {
        let kind = defined
            .iter()
            .find(|filter| filter.name == *name)
            .map(|filter| filter.kind);
        let mut out = Vec::with_capacity(list.len());
        for value in list {
            let moved = dates::relative(value).map_err(|_| AppError::InvalidInput)?;
            out.push(match moved {
                None => value.clone(),
                Some(_) if kind != Some(FilterKind::Date) => return Err(AppError::InvalidInput),
                Some(relative) => relative.resolve(now, offset),
            });
        }
        resolved.insert(name.clone(), out);
    }
    Ok(resolved)
}

/// `resolve_relative` for today: the one call every route makes before it
/// reads the cache or builds the template, so the cache key holds the date
/// and not the words that stand for it.
pub fn resolve_today(
    state: &AppState,
    defined: &[DashboardFilter],
    values: &FilterValues,
) -> Result<FilterValues, AppError> {
    resolve_relative(defined, values, dates::now(), state.config.utc_offset)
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
            range_to: None,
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

    fn date_filter(name: &str) -> DashboardFilter {
        DashboardFilter {
            kind: FilterKind::Date,
            multiple: false,
            ..filter(name, &[])
        }
    }

    fn at(text: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S").unwrap()
    }

    #[test]
    fn relative_dates_become_dates_in_date_filters_only() {
        let defined = [date_filter("from"), date_filter("to"), filter("city", &[])];
        let sent = values(&[
            ("from", &["@day:7"]),
            ("to", &["@month_end:1"]),
            ("city", &["Riyadh"]),
        ]);
        let now = at("2026-12-09 22:30:00");
        let resolved =
            resolve_relative(&defined, &sent, now, UtcOffset::parse("+03:00").unwrap()).unwrap();
        assert_eq!(resolved["from"], ["2026-12-03"]);
        assert_eq!(resolved["to"], ["2026-11-30"]);
        assert_eq!(resolved["city"], ["Riyadh"]);

        let plain = values(&[("from", &["2026-12-01"])]);
        let same = resolve_relative(&defined, &plain, now, UtcOffset::UTC).unwrap();
        assert_eq!(same, plain);
    }

    #[test]
    fn a_relative_value_in_another_kind_of_filter_or_a_bad_one_is_refused() {
        let defined = [date_filter("from"), filter("city", &[])];
        let now = at("2026-12-09 10:00:00");
        for sent in [
            values(&[("city", &["@day:1"])]),
            values(&[("from", &["@day:367"])]),
            values(&[("from", &["@month:25"])]),
            values(&[("from", &["@week:1"])]),
            values(&[("from", &["2026-12-01", "@day"])]),
            // A name the dashboard does not define has no kind to allow it.
            values(&[("gone", &["@day:1"])]),
        ] {
            let result = resolve_relative(&defined, &sent, now, UtcOffset::UTC);
            assert!(matches!(result, Err(AppError::InvalidInput)), "{sent:?}");
        }
    }

    fn paired(name: &str, to: &str) -> DashboardFilter {
        DashboardFilter {
            range_to: Some(to.to_owned()),
            ..date_filter(name)
        }
    }

    #[test]
    fn a_period_is_one_date_filter_ended_by_another() {
        let to = date_filter("to");
        assert!(pairing_is_valid(&[]));
        assert!(pairing_is_valid(&[date_filter("from"), to.clone()]));
        assert!(pairing_is_valid(&[paired("from", "to"), to.clone()]));
        // The order on the dashboard does not matter.
        assert!(pairing_is_valid(&[
            filter("city", &[]),
            to.clone(),
            paired("from", "to")
        ]));

        let many = DashboardFilter {
            multiple: true,
            ..date_filter("to")
        };
        let listed = DashboardFilter {
            allowed_values: vec!["2026-01-01".to_owned()],
            ..date_filter("to")
        };
        let queried = DashboardFilter {
            values_query: Some(ValuesQuery {
                project_id: 1,
                sql: "SELECT 1".to_owned(),
            }),
            ..date_filter("to")
        };
        for bad in [
            // A name that is not on the dashboard, itself, or not a date.
            vec![paired("from", "gone")],
            vec![paired("from", "from")],
            vec![paired("from", "city"), filter("city", &[])],
            // Either half with several values, a list or a query.
            vec![paired("from", "to"), many.clone()],
            vec![paired("from", "to"), listed.clone()],
            vec![paired("from", "to"), queried.clone()],
            vec![
                DashboardFilter {
                    multiple: true,
                    ..paired("from", "to")
                },
                to.clone(),
            ],
            vec![
                DashboardFilter {
                    allowed_values: vec!["2026-01-01".to_owned()],
                    ..paired("from", "to")
                },
                to.clone(),
            ],
            // A second pair, a chain, and a pair that ends in itself.
            vec![
                paired("a", "b"),
                paired("c", "d"),
                date_filter("b"),
                date_filter("d"),
            ],
            vec![paired("a", "b"), paired("b", "c"), date_filter("c")],
            vec![paired("a", "b"), paired("b", "a")],
            vec![paired("a", "b"), paired("c", "b"), date_filter("b")],
        ] {
            assert!(!pairing_is_valid(&bad), "{bad:?}");
        }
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
