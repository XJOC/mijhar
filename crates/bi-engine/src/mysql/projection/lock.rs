use super::{EngineError, GrantTable, MySql, PoolConnection, Projection, metadata, read};
use crate::dialect::quote;
use crate::source::SourceKind;
use sqlx::{AssertSqlSafe, Executor};

pub(super) fn statement(db: &str, plan: &Projection) -> String {
    let schema = quote(db, SourceKind::MySql);
    let table = quote(&plan.table.name, SourceKind::MySql);
    format!("SELECT 1 FROM {schema}.{table} LIMIT 0")
}

pub(super) fn verify(before: &Projection, after: &Projection) -> Result<(), EngineError> {
    if before.table != after.table
        || before.column_types != after.column_types
        || before.positions != after.positions
    {
        return Err(EngineError::ExplorerUnknownTable);
    }
    Ok(())
}

/// A read-only transaction alone does not protect the definition. Reference
/// the inspected base table before trusting a fresh description. Source DDL
/// still needs coordination against same-shape replacements before the pin.
pub(super) async fn pin(
    conn: &mut PoolConnection<MySql>,
    db: &str,
    grant: &GrantTable<'_>,
) -> Result<Projection, EngineError> {
    let before = metadata::inspect(conn, db, grant).await?;
    #[cfg(all(test, feature = "live-db"))]
    super::live_locks::checkpoint(conn, super::live_locks::Stage::Inspected).await;

    conn.execute("START TRANSACTION READ ONLY")
        .await
        .map_err(|e| read::query_error(&e))?;
    conn.execute(AssertSqlSafe(statement(db, &before)))
        .await
        .map_err(|error| {
            match error
                .as_database_error()
                .and_then(|e| e.try_downcast_ref::<sqlx::mysql::MySqlDatabaseError>())
            {
                Some(db) if db.number() == 1146 => EngineError::ExplorerUnknownTable,
                _ => read::query_error(&error),
            }
        })?;
    let after = metadata::inspect(conn, db, grant).await?;
    verify(&before, &after)?;
    #[cfg(all(test, feature = "live-db"))]
    super::live_locks::checkpoint(conn, super::live_locks::Stage::Pinned).await;
    Ok(after)
}

pub(super) async fn release(conn: &mut PoolConnection<MySql>) -> Result<(), EngineError> {
    conn.execute("ROLLBACK")
        .await
        .map_err(|e| read::query_error(&e))?;
    Ok(())
}
