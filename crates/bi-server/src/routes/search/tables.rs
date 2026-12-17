//! The databases of the search index and their tables, from the catalog
//! `GET /projects/:id/schema` reads, without columns or relations. Nothing here
//! goes to `query_logs`: it reads the catalog, not the user's data.

use std::time::Duration;

use bi_engine::explorer;
use bi_store::models::Project;
use futures_util::{StreamExt, TryStreamExt, stream};
use serde::Serialize;

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query;
use crate::rbac::browse::{self, BrowseScope};
use crate::routes::explorer::discovery::selected_catalog;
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
pub(super) async fn read_all(
    state: &AppState,
    browser: &BrowserAccess,
    databases: Vec<(Project, bool)>,
) -> Result<Vec<IndexDatabase>, AppError> {
    let at_once = state.config.max_concurrent_queries.max(1);
    let reads: Vec<_> = databases
        .into_iter()
        .map(|database| read_one(state, browser, database))
        .collect();
    stream::iter(reads).buffered(at_once).try_collect().await
}

/// Source failures omit one catalog. A failed access check stops the entire index.
async fn read_one(
    state: &AppState,
    browser: &BrowserAccess,
    (database, selected): (Project, bool),
) -> Result<IndexDatabase, AppError> {
    let tables = if selected {
        selected_tables(state, browser, &database).await?
    } else {
        full_tables(state, browser, &database).await?
    };
    Ok(IndexDatabase {
        id: database.id,
        name: database.name,
        tables_unavailable: tables.is_none(),
        tables,
    })
}

async fn selected_tables(
    state: &AppState,
    browser: &BrowserAccess,
    database: &Project,
) -> Result<Option<Vec<IndexTable>>, AppError> {
    // Discovery is a snapshot. A later upgrade must not broaden this read.
    let (current, scope) = browse::load(&state.pool, &browser.user, database.id).await?;
    let BrowseScope::Selected(selection) = scope else {
        return Err(AppError::Forbidden);
    };
    if current != *database {
        return Err(AppError::Forbidden);
    }
    let millis = u64::try_from(current.query_timeout_ms).map_err(|_| AppError::Forbidden)?;
    let wait = CATALOG_WAIT.min(Duration::from_millis(millis));
    let read = selected_catalog(state, browser, &current, &selection);
    match tokio::time::timeout(wait, read).await {
        Ok(Ok(catalog)) => Ok(Some(
            catalog
                .tables
                .into_iter()
                .map(|table| IndexTable {
                    name: table.name,
                    approx_rows: None,
                })
                .collect(),
        )),
        Err(_)
        | Ok(Err(AppError::Engine(_) | AppError::SecretKeyMissing | AppError::SecretKeyMismatch)) => {
            Ok(None)
        }
        Ok(Err(error)) => Err(error),
    }
}

async fn full_tables(
    state: &AppState,
    browser: &BrowserAccess,
    database: &Project,
) -> Result<Option<Vec<IndexTable>>, AppError> {
    let unavailable = |error: AppError| {
        let (project_id, code) = (database.id, error.code());
        tracing::warn!(project_id, code, "tables left out of the search index");
        None
    };
    let catalog = match query::runnable_source(state, database) {
        Err(error) => unavailable(error),
        Ok(source) => match explorer::schema_unless_down_checked(
            &state.sources,
            &state.limiter,
            &source,
            CATALOG_WAIT,
            browser.recheck(&state.pool),
        )
        .await
        {
            Ok(catalog) => catalog,
            Err(error @ AppError::Engine(_)) => unavailable(error),
            Err(error) => return Err(error),
        },
    };
    // The catalog stays in the engine's cache; only the names leave it.
    Ok(catalog.map(|catalog| {
        catalog
            .tables
            .iter()
            .map(|table| IndexTable {
                name: table.name.clone(),
                approx_rows: table.approx_rows,
            })
            .collect()
    }))
}
