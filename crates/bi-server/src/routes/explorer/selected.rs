use bi_engine::EngineError;
use bi_engine::explorer::selected::{self, GrantColumn, GrantTable};
use bi_engine::explorer::{PageRequest, TableQuery};
use bi_engine::limits::Output;
use bi_store::models::{Project, QuerySource};
use bi_store::repos::permissions::selection::Selection;

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::{self, slot::Slot};
use crate::state::AppState;

pub(super) async fn execute(
    state: &AppState,
    access: &BrowserAccess,
    project: &Project,
    selection: &Selection,
    query: &TableQuery<'_>,
    page: Option<PageRequest>,
) -> Result<(Output, bool, Slot), AppError> {
    let fields = columns(selection, query)?;
    let grant = GrantTable {
        name: query.table,
        columns: &fields,
    };
    let source = query::runnable_source(state, project)?;
    let slot = super::execution_slot(state, access).await?;
    let permit = state.limiter.acquire().await?;
    access.recheck(&state.pool).await?;
    let (execution, has_next, kind) = match page {
        Some(page) => {
            let result =
                selected::browse(&state.sources, &permit, &source, &grant, query, page).await;
            (result.execution, result.has_next, QuerySource::Explorer)
        }
        None => {
            let execution = selected::export(&state.sources, &permit, &source, &grant, query).await;
            (execution, false, QuerySource::Export)
        }
    };
    drop(permit);
    let run = super::run_context(&access.user, &source, kind);
    let output = query::logged(state, run, execution)
        .await
        .map_err(hide_reference)?;
    Ok((output, has_next, slot))
}

// Reject even when preparing the connection would fail. The engine separately
// checks these names against fresh metadata before reading any data.
fn columns<'a>(
    selection: &'a Selection,
    query: &TableQuery<'_>,
) -> Result<Vec<GrantColumn<'a>>, AppError> {
    if selection
        .tables
        .iter()
        .flat_map(|t| &t.columns)
        .any(|c| c.column_type.eq_ignore_ascii_case("unknown"))
    {
        return Err(AppError::Forbidden);
    }
    let table = selection
        .tables
        .iter()
        .find(|t| t.name == query.table)
        .ok_or(AppError::Forbidden)?;
    for name in [
        query.sort.map(|s| s.column),
        query.search.map(|s| s.column),
        query.filter.map(|f| f.column),
    ]
    .into_iter()
    .flatten()
    {
        if !table.columns.iter().any(|c| c.name == name) {
            return Err(AppError::Forbidden);
        }
    }
    Ok(table
        .columns
        .iter()
        .map(|column| GrantColumn {
            name: &column.name,
            column_type: &column.column_type,
        })
        .collect())
}

fn hide_reference(error: AppError) -> AppError {
    match error {
        AppError::Engine(
            EngineError::ExplorerUnknownTable | EngineError::ExplorerUnknownColumn,
        ) => AppError::Forbidden,
        other => other,
    }
}

#[cfg(test)]
mod tests;
