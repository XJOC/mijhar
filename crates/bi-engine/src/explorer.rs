//! The table explorer: the project's catalog, and the browse and export
//! queries built from it. A table or column name from the user reaches SQL
//! only after it matches the catalog exactly; values are always bound.

use std::sync::Arc;

use crate::EngineError;
use crate::executor;
use crate::limits::QueryLimiter;
use crate::source::{ProjectSource, Sources};

/// The project's tables and views, sorted by name.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Catalog {
    pub tables: Vec<Table>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Table {
    pub name: String,
    /// Views are browsed like tables.
    pub view: bool,
    /// The server's estimate; `None` for views.
    pub approx_rows: Option<u64>,
    /// In the table's own order.
    pub columns: Vec<Column>,
    /// Foreign keys from this table to tables of the same database.
    pub relations: Vec<Relation>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Column {
    pub name: String,
    /// The server's type name without its size, such as `varchar`.
    pub data_type: String,
    pub nullable: bool,
    pub primary_key: bool,
}

/// `column` holds values of `ref_table.ref_column`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Relation {
    pub column: String,
    pub ref_table: String,
    pub ref_column: String,
}

impl Catalog {
    pub(crate) fn new(mut tables: Vec<Table>) -> Self {
        tables.sort_by(|a, b| a.name.cmp(&b.name));
        Self { tables }
    }

    /// Exact, case-sensitive match: the only way a user's table name gets in.
    pub fn table(&self, name: &str) -> Option<&Table> {
        let i = self.position(name)?;
        self.tables.get(i)
    }

    pub(crate) fn table_mut(&mut self, name: &str) -> Option<&mut Table> {
        let i = self.position(name)?;
        self.tables.get_mut(i)
    }

    fn position(&self, name: &str) -> Option<usize> {
        self.tables
            .binary_search_by(|table| table.name.as_str().cmp(name))
            .ok()
    }
}

/// The project's catalog, read again at most once a minute.
pub async fn schema(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
) -> Result<Arc<Catalog>, EngineError> {
    let _slot = limiter.acquire().await?;
    sources.catalog(project, executor::deadline(project)).await
}
