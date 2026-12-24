//! A link narrows an existing list. Both its definition and the physical
//! columns must agree before the guarded child query can be used.

use bi_engine::explorer::{self, Catalog};
use bi_engine::guard::{self, LinkedFilters};
use bi_store::json_fields::{DashboardFilter, FilterKind, ValuesQuery};
use bi_store::repos::projects;

use crate::error::AppError;
use crate::query::{self, filters};
use crate::routes::input::require;
use crate::state::AppState;

#[cfg(test)]
mod tests;

/// The caller checks access to the dashboard and both sources first.
pub(crate) async fn validate(
    state: &AppState,
    filters: &[DashboardFilter],
) -> Result<(), AppError> {
    let Some((parent, child)) = queries(filters)? else {
        return Ok(());
    };
    let project = projects::get(&state.pool, parent.project_id).await?;
    let source = query::values_source(state, &project)?;
    let linked = guard::linked_filters(&parent.sql, &child.sql, &source.db_name, source.kind)
        .map_err(|_| AppError::InvalidInput)?;
    let catalog = explorer::schema(&state.sources, &state.limiter, &source).await?;
    require(matches_catalog(&linked, &catalog))
}

pub(super) fn queries(
    filters: &[DashboardFilter],
) -> Result<Option<(&ValuesQuery, &ValuesQuery)>, AppError> {
    let mut edges = filters
        .iter()
        .filter_map(|child| Some((child, child.depends_on.as_deref()?)));
    let Some((child, name)) = edges.next() else {
        return Ok(None);
    };
    require(edges.next().is_none() && child.name != name && filters::names_are_valid(filters))?;
    let parent = filters
        .iter()
        .find(|filter| filter.name == name)
        .ok_or(AppError::InvalidInput)?;
    let parent = single_query(parent)?;
    let child = single_query(child)?;
    require(parent.project_id == child.project_id)?;
    Ok(Some((parent, child)))
}

fn single_query(filter: &DashboardFilter) -> Result<&ValuesQuery, AppError> {
    require(
        filter.kind == FilterKind::Text
            && !filter.multiple
            && filter.range_to.is_none()
            && filter.allowed_values.is_empty()
            && filter.accepts_defaults(&filter.default_values),
    )?;
    filter.values_query.as_ref().ok_or(AppError::InvalidInput)
}

pub(super) fn matches_catalog(linked: &LinkedFilters, catalog: &Catalog) -> bool {
    let Some(table) = catalog.table(&linked.table) else {
        return false;
    };
    let text = |name: &str| {
        table.columns.iter().any(|column| {
            column.name == name
                && matches!(
                    column.data_type.as_str(),
                    "char"
                        | "varchar"
                        | "character"
                        | "character varying"
                        | "tinytext"
                        | "text"
                        | "mediumtext"
                        | "longtext"
                )
        })
    };
    !table.view
        && text(&linked.parent_key)
        && text(&linked.child_key)
        && linked.parent_label.as_deref().is_none_or(text)
        && linked.child_label.as_deref().is_none_or(text)
}
