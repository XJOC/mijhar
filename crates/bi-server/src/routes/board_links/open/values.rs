use bi_engine::template;
use bi_store::json_fields::{BoardLink, DashboardFilter, FilterKind};
use sqlx::types::chrono::NaiveDateTime;

use super::OpenBody;
use crate::dates::{self, UtcOffset};
use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
use crate::routes::input::{not_blank, require};

pub(super) struct Values {
    pub(super) source: FilterValues,
    pub(super) destination: FilterValues,
    pub(super) mapped: FilterValues,
}

pub(super) fn prepare(
    link: &BoardLink,
    body: &OpenBody,
    source: &[DashboardFilter],
    destination: &[DashboardFilter],
    offset: UtcOffset,
) -> Result<Values, AppError> {
    require(
        body.column == link.column && not_blank(&body.value) && body.value.chars().count() <= 1000,
    )?;
    // The same midnight must apply to both checks, even across a long list lookup.
    let now = dates::now();
    let source = checked(source, &body.filters, now, offset)?;
    let mut mapped = FilterValues::from([(link.target.clone(), vec![body.value.clone()])]);
    for pair in &link.filters {
        let applied = body
            .filters
            .get(&pair.source)
            .filter(|values| !values.is_empty())
            .ok_or(AppError::InvalidInput)?;
        require(!mapped.contains_key(&pair.target))?;
        mapped.insert(pair.target.clone(), applied.clone());
    }

    // A default can constrain another field, but must never become an explicit
    // override in the URL. An empty source selection is not a missing default.
    let mut effective = mapped.clone();
    for filter in destination {
        if !filter.default_values.is_empty() && !effective.contains_key(&filter.name) {
            require(filter.accepts_defaults(&filter.default_values))?;
            effective.insert(filter.name.clone(), filter.default_values.clone());
        }
    }
    Ok(Values {
        source,
        destination: checked(destination, &effective, now, offset)?,
        mapped,
    })
}

fn checked(
    defined: &[DashboardFilter],
    raw: &FilterValues,
    now: NaiveDateTime,
    offset: UtcOffset,
) -> Result<FilterValues, AppError> {
    require(filters::names_are_valid(defined) && filters::values_queries_are_valid(defined))?;
    for filter in defined {
        let Some(list) = raw.get(&filter.name) else {
            continue;
        };
        require(list.iter().all(|value| not_blank(value)))?;
        if list.iter().any(|value| value.starts_with('@')) {
            require(
                filter.kind == FilterKind::Date
                    && !filter.multiple
                    && filter.allowed_values.is_empty()
                    && filter.values_query.is_none(),
            )?;
        }
    }

    let resolved = filters::resolve_relative(defined, raw, now, offset)?;
    for mut variable in filters::variables(defined, &resolved)? {
        if !variable.values.is_empty() {
            // The widget may not reference this filter. Use a fixed placeholder
            // to apply the engine's type, cardinality and bind limits anyway.
            variable.name = "value";
            template::render("{{value}}", &[variable]).map_err(|_| AppError::InvalidInput)?;
        }
    }
    Ok(resolved)
}

pub(super) fn dynamic_names(defined: &[DashboardFilter], values: &FilterValues) -> Vec<String> {
    defined
        .iter()
        .filter(|filter| {
            filter.values_query.is_some()
                && values
                    .get(&filter.name)
                    .is_some_and(|list| !list.is_empty())
        })
        .map(|filter| filter.name.clone())
        .collect()
}
