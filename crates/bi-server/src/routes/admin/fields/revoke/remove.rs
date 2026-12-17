use std::collections::BTreeSet;

use bi_store::repos::permissions::selection::{self, SelectedTable};

use super::super::model::TableInput;
use super::AppError;

pub(super) fn subtract(json: &str, requested: &[TableInput]) -> Result<Option<String>, AppError> {
    let mut tables: Vec<SelectedTable> =
        serde_json::from_str(json).map_err(|_| AppError::Conflict)?;
    selection::validate(&tables).map_err(|_| AppError::Conflict)?;
    if requested.is_empty() || requested.len() > tables.len() {
        return Err(AppError::InvalidInput);
    }
    let mut seen = BTreeSet::new();
    for item in requested {
        let table = tables
            .iter_mut()
            .find(|t| t.name == item.name)
            .ok_or(AppError::InvalidInput)?;
        if !seen.insert(&item.name)
            || item.columns.is_empty()
            || item.columns.len() > table.columns.len()
        {
            return Err(AppError::InvalidInput);
        }
        let mut names: BTreeSet<_> = item.columns.iter().map(String::as_str).collect();
        let before = table.columns.len();
        table
            .columns
            .retain(|column| !names.remove(column.name.as_str()));
        if !names.is_empty() || before - table.columns.len() != item.columns.len() {
            return Err(AppError::InvalidInput);
        }
    }
    tables.retain(|table| !table.columns.is_empty());
    if tables.is_empty() {
        return Ok(None);
    }
    selection::validate(&tables)?;
    serde_json::to_string(&tables)
        .map(Some)
        .map_err(|_| AppError::Conflict)
}
