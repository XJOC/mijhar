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

/// The query parameters the web app puts in a dashboard's address itself: the
/// open tab, and the card a search result points at. A filter's values travel
/// in the same URL under its name, so those names are taken.
const LINK_PARAMS: [&str; 2] = ["tab", "card"];

/// Filter values reach the query by name, so a blank or repeated name is the
/// caller's mistake. `bi-store` refuses a repeat too, but as a conflict. The
/// name is compared as it is written in the link, so `Tab` and `tabs` are
/// fine.
pub fn names_are_valid(filters: &[DashboardFilter]) -> bool {
    let mut names = HashSet::new();
    filters.iter().all(|filter| {
        not_blank(&filter.name)
            && !LINK_PARAMS.contains(&filter.name.as_str())
            && names.insert(filter.name.as_str())
    })
}

/// A linked child always needs a query, including in imported drafts.
/// A query must have SQL and cannot coexist with a fixed list.
pub fn values_queries_are_valid(filters: &[DashboardFilter]) -> bool {
    filters.iter().all(|filter| match &filter.values_query {
        Some(query) => not_blank(&query.sql) && filter.allowed_values.is_empty(),
        None => filter.depends_on.is_none(),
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

/// A variable with no value for each of `defined`.
pub fn without_values(defined: &[DashboardFilter]) -> impl Iterator<Item = Variable<'_>> {
    defined.iter().map(|filter| Variable {
        name: &filter.name,
        kind: var_kind(filter.kind),
        multiple: filter.multiple,
        values: NO_VALUES,
    })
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

/// The values a report or an alert holds, ready to run at `now`: its run,
/// check, preview and test all start here. A value under a name the dashboard
/// no longer has (the filter was removed or renamed) fails the whole job,
/// since running without it would give numbers about something else. A gone
/// name that holds nothing narrows nothing, and is dropped.
pub fn resolve_saved(
    defined: &[DashboardFilter],
    values: &FilterValues,
    now: NaiveDateTime,
    offset: UtcOffset,
) -> Result<FilterValues, AppError> {
    super::unattended::require_independent(defined)?;
    let (held, lost) = on_dashboard(defined, values);
    if lost {
        return Err(AppError::SavedFilterMissing);
    }
    resolve_relative(defined, &held, now, offset)
}

/// The filter rules for a report or an alert being saved. A paused one sends
/// nothing, so a gone filter does not stop it from being saved as it is:
/// something broken can always be switched off, and only switching it on is
/// refused. Every other rule holds either way.
pub fn check_saved(
    defined: &[DashboardFilter],
    values: &FilterValues,
    paused: bool,
    now: NaiveDateTime,
    offset: UtcOffset,
) -> Result<(), AppError> {
    let (held, lost) = on_dashboard(defined, values);
    if lost && !paused {
        return Err(AppError::SavedFilterMissing);
    }
    let resolved = resolve_relative(defined, &held, now, offset)?;
    variables(defined, &resolved)?;
    Ok(())
}

/// `values` under the names the dashboard has, and whether a name it does not
/// have held a value.
fn on_dashboard(defined: &[DashboardFilter], values: &FilterValues) -> (FilterValues, bool) {
    let mut held = FilterValues::new();
    let mut lost = false;
    for (name, list) in values {
        if defined.iter().any(|filter| filter.name == *name) {
            held.insert(name.clone(), list.clone());
        } else {
            lost |= list.iter().any(|value| !value.is_empty());
        }
    }
    (held, lost)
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
            default_values: Vec::new(),
            values_query: None,
            range_to: None,
            depends_on: None,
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
    fn the_card_name_is_reserved_for_the_link() {
        assert!(!names_are_valid(&[filter("card", &[])]));
        assert!(names_are_valid(&[
            filter("cards", &[]),
            filter("Card", &[])
        ]));
    }

    #[test]
    fn a_values_query_needs_sql_and_excludes_a_fixed_list() {
        let with = |sql: &str, allowed: &[&str]| DashboardFilter {
            values_query: Some(ValuesQuery {
                project_id: 1,
                sql: sql.to_owned(),
            }),
            depends_on: None,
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
            depends_on: None,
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
