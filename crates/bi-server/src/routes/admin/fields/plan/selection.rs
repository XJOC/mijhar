use super::{AppError, Catalog, TableInput};
use bi_store::repos::permissions::selection::{self, SelectedColumn, SelectedTable};
use std::collections::BTreeMap;

struct Table<'a> {
    position: usize,
    columns: BTreeMap<&'a str, (usize, &'a SelectedColumn)>,
}

pub(super) struct Index<'a>(BTreeMap<&'a str, Table<'a>>);

impl<'a> Index<'a> {
    pub(super) fn new(catalog: &'a Catalog) -> Result<Self, AppError> {
        let mut tables = BTreeMap::new();
        for (position, table) in catalog.tables.iter().enumerate() {
            let mut columns = BTreeMap::new();
            for (i, column) in table.columns.iter().enumerate() {
                if columns.insert(column.name.as_str(), (i, column)).is_some() {
                    return Err(AppError::Conflict);
                }
            }
            if tables
                .insert(table.name.as_str(), Table { position, columns })
                .is_some()
            {
                return Err(AppError::Conflict);
            }
        }
        Ok(Self(tables))
    }

    pub(super) fn select(&self, input: &[TableInput]) -> Result<Vec<SelectedTable>, AppError> {
        if !(1..=64).contains(&input.len()) {
            return Err(AppError::InvalidInput);
        }
        // Bound copied metadata before checking the compact JSON size in the store.
        let mut bytes = 64 * 1024usize;
        let mut remaining = 512usize;
        let mut tables = BTreeMap::new();
        for request in input {
            remaining = remaining
                .checked_sub(request.columns.len())
                .ok_or(AppError::InvalidInput)?;
            let table = self
                .0
                .get(request.name.as_str())
                .ok_or(AppError::InvalidInput)?;
            if request.name.chars().count() > 64 || tables.contains_key(&table.position) {
                return Err(AppError::InvalidInput);
            }
            let mut columns = BTreeMap::new();
            for name in &request.columns {
                let &(position, column) = table
                    .columns
                    .get(name.as_str())
                    .ok_or(AppError::InvalidInput)?;
                bytes = bytes
                    .checked_sub(column.column_type.len())
                    .ok_or(AppError::InvalidInput)?;
                if name.chars().count() > 64 || columns.insert(position, column.clone()).is_some() {
                    return Err(AppError::InvalidInput);
                }
            }
            tables.insert(
                table.position,
                SelectedTable {
                    name: request.name.clone(),
                    columns: columns.into_values().collect(),
                },
            );
        }
        let result: Vec<_> = tables.into_values().collect();
        selection::validate(&result).map_err(|_| AppError::InvalidInput)?;
        Ok(result)
    }
}
