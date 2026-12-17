use super::{check_project, check_query};
use crate::EngineError;
use crate::dialect::quote;
use crate::explorer::{PageRequest, Table, TableQuery, complete, page_bounds};
use crate::source::ProjectSource;
use crate::template::Rendered;

/// Only the pinned metadata supplies identifiers, physical order and complete key flags.
pub(crate) fn render(
    table: &Table,
    query: &TableQuery<'_>,
    page: Option<PageRequest>,
    project: &ProjectSource,
) -> Result<Rendered, EngineError> {
    check_project(project)?;
    if table.view || !super::identifier(&table.name) {
        return Err(EngineError::ExplorerUnknownTable);
    }
    if table.columns.is_empty() {
        return Err(EngineError::ExplorerUnknownColumn);
    }
    check_query(query, &table.name, |name| {
        table.columns.iter().any(|c| c.name == name)
    })?;
    let (limit, offset) = match page {
        Some(page) => {
            let (limit, offset) = page_bounds(page)?;
            (limit, Some(offset))
        }
        None => (project.limits.max_rows.saturating_add(1), None),
    };
    let kind = project.kind;
    let mut sql = String::from("SELECT ");
    for (index, column) in table.columns.iter().enumerate() {
        if index != 0 {
            sql.push_str(", ");
        }
        sql.push_str(&quote(&column.name, kind));
    }
    sql.push_str(" FROM ");
    sql.push_str(&quote(&project.db_name, kind));
    sql.push('.');
    sql.push_str(&quote(&table.name, kind));
    complete(sql, table, query, limit, offset, kind)
}
