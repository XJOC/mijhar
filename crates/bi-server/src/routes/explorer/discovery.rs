//! Selected discovery must never reuse a full or previously filtered catalog.

use bi_engine::EngineError;
use bi_engine::explorer::Catalog;
use bi_engine::explorer::selected::{self, GrantColumn, GrantTable};
use bi_store::models::Project;
use bi_store::repos::permissions::selection::Selection;
use bi_store::repos::schema_labels::TableLabels;

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query;
use crate::rbac::browse::{self, BrowseScope};
use crate::state::AppState;

pub(crate) async fn selected_catalog(
    state: &AppState,
    browser: &BrowserAccess,
    project: &Project,
    selection: &Selection,
) -> Result<Catalog, AppError> {
    let permit = state.limiter.acquire().await?;
    browser.recheck(&state.pool).await?;
    // A caller may have waited with an older project or a different role's fields.
    let (current, BrowseScope::Selected(grant)) =
        browse::load(&state.pool, &browser.user, project.id).await?
    else {
        return Err(AppError::Forbidden);
    };
    if &current != project || &grant != selection {
        return Err(AppError::Forbidden);
    }

    let mut columns = Vec::with_capacity(grant.tables.len());
    for table in &grant.tables {
        let mut fields = Vec::with_capacity(table.columns.len());
        for column in &table.columns {
            if column.column_type.eq_ignore_ascii_case("unknown") {
                return Err(AppError::Forbidden);
            }
            fields.push(GrantColumn {
                name: &column.name,
                column_type: &column.column_type,
            });
        }
        columns.push(fields);
    }
    let tables = grant
        .tables
        .iter()
        .zip(&columns)
        .map(|(table, columns)| GrantTable {
            name: &table.name,
            columns,
        })
        .collect::<Vec<_>>();
    let source = query::runnable_source(state, &current)?;
    browser.recheck(&state.pool).await?;
    selected::schema(&state.sources, &permit, &source, &tables)
        .await
        .map_err(|error| match error {
            EngineError::ExplorerUnknownTable | EngineError::ExplorerUnknownColumn => {
                AppError::Forbidden
            }
            other => other.into(),
        })
}

pub(super) fn retain_labels(labels: &mut Vec<TableLabels>, catalog: &Catalog) {
    labels.retain_mut(|group| {
        let Some(table) = catalog.table(&group.name) else {
            return false;
        };
        group
            .columns
            .retain(|label| table.columns.iter().any(|column| column.name == label.name));
        group.label.is_some() || !group.columns.is_empty()
    });
}

#[cfg(test)]
mod tests;
