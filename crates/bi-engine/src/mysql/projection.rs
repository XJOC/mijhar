//! Selected browsing never consults the shared catalog or releases the
//! connection between verifying a table and reading its rows.
use sqlx::pool::PoolConnection;
use sqlx::{MySql, mysql::MySqlPool};
use tokio::time::{Instant, timeout_at};

use crate::EngineError;
use crate::executor::{Fetched, Format, Sink};
use crate::explorer::selected::{self, GrantTable};
use crate::explorer::{Catalog, PageRequest, Table, TableQuery};
use crate::mysql::read;
use crate::source::ProjectSource;

pub(super) mod descriptor;
mod lock;
mod metadata;

#[cfg(test)]
#[cfg(feature = "live-db")]
mod live_locks;
#[cfg(test)]
mod pin_tests;

pub(crate) struct Projection {
    pub(crate) table: Table,
    pub(crate) column_types: Vec<String>,
    // Physical ordinals include gaps left by unselected columns.
    positions: Vec<u64>,
}

async fn acquire(
    pool: &MySqlPool,
    deadline: Instant,
) -> Result<PoolConnection<MySql>, EngineError> {
    let mut conn = read::acquire(pool, deadline).await?;
    // Dropping the caller at any await must never recycle a transaction.
    conn.close_on_drop();
    Ok(conn)
}

pub(crate) async fn schema(
    pool: &MySqlPool,
    project: &ProjectSource,
    tables: &[GrantTable<'_>],
    deadline: Instant,
) -> Result<Catalog, EngineError> {
    let mut conn = acquire(pool, deadline).await?;
    timeout_at(deadline, async {
        let mut visible = Vec::with_capacity(tables.len());
        for grant in tables {
            let result = lock::pin(&mut conn, &project.db_name, grant).await;
            match result {
                Ok(plan) => visible.push(plan.table),
                Err(EngineError::ExplorerUnknownTable | EngineError::ExplorerUnknownColumn) => {}
                Err(error) => return Err(error),
            }
            lock::release(&mut conn).await?;
        }
        Ok(Catalog::new(visible))
    })
    .await
    .map_err(|_| EngineError::QueryTimeout)?
}

pub(crate) async fn fetch(
    pool: &MySqlPool,
    project: &ProjectSource,
    grant: &GrantTable<'_>,
    query: &TableQuery<'_>,
    page: Option<PageRequest>,
    deadline: Instant,
) -> Result<Fetched, EngineError> {
    let mut conn = acquire(pool, deadline).await?;
    timeout_at(deadline, async move {
        let plan = lock::pin(&mut conn, &project.db_name, grant).await?;
        let rendered = selected::render(&plan.table, query, page, project)?;
        let format = if page.is_some() {
            Format::Json
        } else {
            Format::Csv
        };
        let result = read::read_projected(
            &mut conn,
            &rendered,
            &plan,
            project.limits,
            Sink::Buffer(format),
            page.map(|p| p.size),
        )
        .await;
        if matches!(&result, Ok(fetched) if !fetched.output.truncated) {
            #[cfg(all(test, feature = "live-db"))]
            live_locks::checkpoint(&mut conn, live_locks::Stage::Consumed).await;
            lock::release(&mut conn).await?;
        } else {
            // No further commands on a possibly unfinished result stream.
            read::discard(conn).await;
        }
        result
    })
    .await
    .map_err(|_| EngineError::QueryTimeout)?
}

pub(crate) use metadata::choices::choices;
