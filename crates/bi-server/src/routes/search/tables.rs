//! The databases of the search index and their tables, from the catalog
//! `GET /projects/:id/schema` reads, without columns or relations. Nothing here
//! goes to `query_logs`: it reads the catalog, not the user's data.

use std::time::Duration;

use bi_engine::explorer;
use bi_store::models::Project;
use futures_util::{StreamExt, stream};
use serde::Serialize;

use crate::error::AppError;
use crate::query;
use crate::state::AppState;

/// The longest a search waits for one database: the whole answer is held up
/// by the slowest one.
const CATALOG_WAIT: Duration = Duration::from_secs(5);

#[derive(Debug, Serialize)]
pub struct IndexDatabase {
    id: i64,
    name: String,
    /// `None` when the database could not be read, now or under a minute ago.
    tables: Option<Vec<IndexTable>>,
    tables_unavailable: bool,
}

#[derive(Debug, Serialize)]
struct IndexTable {
    name: String,
    approx_rows: Option<u64>,
}

/// Reads the catalogs side by side, in the order given. Each read waits for one
/// of the server's query slots and ends within `CATALOG_WAIT` or its database's
/// shorter timeout, so one request never has more reads running than the server
/// allows queries.
pub async fn read_all(state: &AppState, databases: Vec<Project>) -> Vec<IndexDatabase> {
    let at_once = state.config.max_concurrent_queries.max(1);
    let reads: Vec<_> = databases
        .into_iter()
        .map(|database| read_one(state, database))
        .collect();
    stream::iter(reads).buffered(at_once).collect().await
}

/// A database that cannot be read costs its tables and nothing else.
async fn read_one(state: &AppState, database: Project) -> IndexDatabase {
    let tables = tables_of(state, &database).await.unwrap_or_else(|error| {
        let (project_id, code) = (database.id, error.code());
        tracing::warn!(project_id, code, "tables left out of the search index");
        None
    });
    IndexDatabase {
        id: database.id,
        name: database.name,
        tables_unavailable: tables.is_none(),
        tables,
    }
}

/// `None` when a read failed under a minute ago, so none was tried.
async fn tables_of(
    state: &AppState,
    database: &Project,
) -> Result<Option<Vec<IndexTable>>, AppError> {
    let source = query::runnable_source(state, database)?;
    let catalog =
        explorer::schema_unless_down(&state.sources, &state.limiter, &source, CATALOG_WAIT).await?;
    // The catalog stays in the engine's cache; only the names leave it.
    Ok(catalog.map(|catalog| {
        let tables = catalog.tables.iter().map(|table| IndexTable {
            name: table.name.clone(),
            approx_rows: table.approx_rows,
        });
        tables.collect()
    }))
}
