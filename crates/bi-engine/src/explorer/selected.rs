//! Restricted exploration uses the caller's existing permit and never the shared catalog.

use std::collections::BTreeSet;
use std::time::Instant;

use sqlx::MySqlPool;
use tokio::sync::SemaphorePermit;

use super::{Catalog, Page, PageRequest, TableQuery, page_bounds};
use crate::EngineError;
use crate::executor::{self, Execution, Fetched};
use crate::mysql::projection;
use crate::source::{Pool, ProjectSource, SourceKind, Sources};

mod render;
pub(crate) use render::render;

#[derive(Debug, Clone, Copy)]
pub struct GrantColumn<'a> {
    pub name: &'a str,
    /// Full COLUMN_TYPE, checked against fresh metadata on the pinned connection.
    pub column_type: &'a str,
}

#[derive(Debug, Clone, Copy)]
pub struct GrantTable<'a> {
    pub name: &'a str,
    pub columns: &'a [GrantColumn<'a>],
}

pub async fn schema(
    sources: &Sources,
    _slot: &SemaphorePermit<'_>,
    project: &ProjectSource,
    tables: &[GrantTable<'_>],
) -> Result<Catalog, EngineError> {
    validate(project, tables)?;
    let deadline = executor::deadline(project);
    let pool = mysql_pool(sources, project)?;
    projection::schema(&pool, project, tables, deadline).await
}

pub async fn browse(
    sources: &Sources,
    _slot: &SemaphorePermit<'_>,
    project: &ProjectSource,
    table: &GrantTable<'_>,
    query: &TableQuery<'_>,
    page: PageRequest,
) -> Page {
    let started = Instant::now();
    let result = fetch(sources, project, table, query, Some(page)).await;
    Page {
        has_next: result.as_ref().is_ok_and(|f| f.has_next),
        execution: executor::finish(project, started, result.map(|f| f.output)),
    }
}

pub async fn export(
    sources: &Sources,
    _slot: &SemaphorePermit<'_>,
    project: &ProjectSource,
    table: &GrantTable<'_>,
    query: &TableQuery<'_>,
) -> Execution {
    let started = Instant::now();
    let result = fetch(sources, project, table, query, None).await;
    executor::finish(project, started, result.map(|f| f.output))
}

async fn fetch(
    sources: &Sources,
    project: &ProjectSource,
    grant: &GrantTable<'_>,
    query: &TableQuery<'_>,
    page: Option<PageRequest>,
) -> Result<Fetched, EngineError> {
    validate(project, std::slice::from_ref(grant))?;
    check_query(query, grant.name, |name| {
        grant.columns.iter().any(|c| c.name == name)
    })?;
    if let Some(page) = page {
        page_bounds(page)?;
    }
    let deadline = executor::deadline(project);
    let pool = mysql_pool(sources, project)?;
    projection::fetch(&pool, project, grant, query, page, deadline).await
}

#[cfg(test)]
thread_local! {
    pub(super) static POOL_LOOKUPS: std::cell::Cell<usize> = const { std::cell::Cell::new(0) };
}

fn mysql_pool(sources: &Sources, project: &ProjectSource) -> Result<MySqlPool, EngineError> {
    #[cfg(test)]
    POOL_LOOKUPS.set(POOL_LOOKUPS.get() + 1);
    match sources.pool(project)? {
        Pool::MySql(pool) => Ok(pool),
        _ => Err(EngineError::SourceKindUnsupported),
    }
}

fn check_project(project: &ProjectSource) -> Result<(), EngineError> {
    if project.kind != SourceKind::MySql {
        return Err(EngineError::SourceKindUnsupported);
    }
    if !identifier(&project.db_name) {
        return Err(EngineError::ExplorerUnknownTable);
    }
    Ok(())
}

fn valid_text(value: &str) -> bool {
    !value.is_empty() && value != "*" && value.trim() == value && !value.contains(char::is_control)
}

fn identifier(name: &str) -> bool {
    name.len() <= 256 && valid_text(name) && name.chars().count() <= 64
}

fn validate(project: &ProjectSource, tables: &[GrantTable<'_>]) -> Result<(), EngineError> {
    check_project(project)?;
    if tables.is_empty() {
        return Err(EngineError::ExplorerUnknownTable);
    }
    if tables.len() > 64 {
        return Err(EngineError::CatalogTooLarge);
    }
    let mut names = BTreeSet::new();
    let mut remaining = 512;
    // The store bounds the serialized grant. Bound borrowed text independently here.
    let mut bytes = 64 * 1024usize;
    for table in tables {
        if !identifier(table.name) || !names.insert(table.name) {
            return Err(EngineError::ExplorerUnknownTable);
        }
        if table.columns.is_empty() {
            return Err(EngineError::ExplorerUnknownColumn);
        }
        if table.columns.len() > remaining {
            return Err(EngineError::CatalogTooLarge);
        }
        remaining -= table.columns.len();
        bytes = bytes
            .checked_sub(table.name.len())
            .ok_or(EngineError::CatalogTooLarge)?;
        let mut columns = BTreeSet::new();
        for col in table.columns {
            bytes = bytes
                .checked_sub(col.name.len())
                .and_then(|n| n.checked_sub(col.column_type.len()))
                .ok_or(EngineError::CatalogTooLarge)?;
            if !identifier(col.name) || !columns.insert(col.name) || !valid_text(col.column_type) {
                return Err(EngineError::ExplorerUnknownColumn);
            }
        }
    }
    Ok(())
}

fn check_query(
    query: &TableQuery<'_>,
    table: &str,
    contains: impl Fn(&str) -> bool,
) -> Result<(), EngineError> {
    if query.table != table {
        return Err(EngineError::ExplorerUnknownTable);
    }
    // An empty search omits the predicate, never the permission check.
    for name in [
        query.sort.map(|s| s.column),
        query.search.map(|s| s.column),
        query.filter.map(|f| f.column),
    ]
    .into_iter()
    .flatten()
    {
        if !contains(name) {
            return Err(EngineError::ExplorerUnknownColumn);
        }
    }
    Ok(())
}

mod catalog;
pub use catalog::{ChoiceColumn, ChoiceTable, choices};
pub(crate) use catalog::{choice_identifier, choice_type};
