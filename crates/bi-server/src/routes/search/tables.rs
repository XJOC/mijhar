//! The databases of the search index and their tables, from the catalog
//! `GET /projects/:id/schema` reads, without columns or relations. Nothing here
//! goes to `query_logs`: it reads the catalog, not the user's data.

use bi_engine::explorer;
use bi_store::models::Project;
use futures_util::{StreamExt, stream};
use serde::Serialize;

use crate::error::AppError;
use crate::query;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct IndexDatabase {
    id: i64,
    name: String,
    /// `None` when the database could not be read.
    tables: Option<Vec<IndexTable>>,
    tables_unavailable: bool,
}

#[derive(Debug, Serialize)]
struct IndexTable {
    name: String,
    approx_rows: Option<u64>,
}

/// Reads the catalogs side by side, in the order given. Each read waits for one
/// of the server's query slots and ends within its database's timeout, so one
/// request never has more reads running than the server allows queries.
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
    let tables = match tables_of(state, &database).await {
        Ok(tables) => Some(tables),
        Err(error) => {
            let (project_id, code) = (database.id, error.code());
            tracing::warn!(project_id, code, "tables left out of the search index");
            None
        }
    };
    IndexDatabase {
        id: database.id,
        name: database.name,
        tables_unavailable: tables.is_none(),
        tables,
    }
}

async fn tables_of(state: &AppState, database: &Project) -> Result<Vec<IndexTable>, AppError> {
    let source = query::runnable_source(state, database)?;
    let catalog = explorer::schema(&state.sources, &state.limiter, &source).await?;
    // The catalog stays in the engine's cache; only the names leave it.
    let tables = catalog.tables.iter().map(|table| IndexTable {
        name: table.name.clone(),
        approx_rows: table.approx_rows,
    });
    Ok(tables.collect())
}
