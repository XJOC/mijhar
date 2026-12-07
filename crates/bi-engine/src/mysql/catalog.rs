//! The project's tables, columns and relations, read from
//! `INFORMATION_SCHEMA` row by row. Every query names the project's database
//! through a bound value, so another database on the same server never shows,
//! even when the reader user may see it.

use futures_util::TryStreamExt;
use sqlx::mysql::{MySqlPool, MySqlRow};
use sqlx::pool::PoolConnection;
use sqlx::{MySql, Row};
use tokio::time::{Instant, timeout_at};

use crate::EngineError;
use crate::explorer::{Catalog, Column, Relation, Table};
use crate::mysql::read;

/// Bounds on one catalog. A column takes about 100 bytes, so a full catalog
/// stays near 2 MB.
const MAX_TABLES: u64 = 1_000;
const MAX_COLUMNS: u64 = 20_000;
const MAX_RELATIONS: u64 = 5_000;

const TABLES: &str = "SELECT TABLE_NAME, TABLE_TYPE, TABLE_ROWS \
     FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? LIMIT ?";

const COLUMNS: &str = "SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_KEY \
     FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? \
     ORDER BY TABLE_NAME, ORDINAL_POSITION LIMIT ?";

/// Only relations inside the project's database: another database cannot be
/// browsed, so a jump there would lead nowhere.
const RELATIONS: &str = "SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, \
     REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE \
     WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_SCHEMA = TABLE_SCHEMA \
     AND REFERENCED_TABLE_NAME IS NOT NULL \
     ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION LIMIT ?";

pub(crate) async fn load(
    pool: &MySqlPool,
    db_name: &str,
    deadline: Instant,
) -> Result<Catalog, EngineError> {
    let mut conn = read::acquire(pool, deadline).await?;
    let result = timeout_at(deadline, read_catalog(&mut conn, db_name))
        .await
        .unwrap_or(Err(EngineError::QueryTimeout));
    if result.is_err() {
        read::discard(conn).await;
    }
    result
}

async fn read_catalog(
    conn: &mut PoolConnection<MySql>,
    db_name: &str,
) -> Result<Catalog, EngineError> {
    let mut tables = Vec::new();
    each_row(conn, TABLES, db_name, MAX_TABLES, |row| {
        let kind: String = row.try_get(1)?;
        tables.push(Table {
            name: row.try_get(0)?,
            view: kind == "VIEW",
            approx_rows: row.try_get(2)?,
            columns: Vec::new(),
            relations: Vec::new(),
        });
        Ok(())
    })
    .await?;
    let mut catalog = Catalog::new(tables);

    each_row(conn, COLUMNS, db_name, MAX_COLUMNS, |row| {
        let table: String = row.try_get(0)?;
        // A table created between the two queries is left out.
        if let Some(table) = catalog.table_mut(&table) {
            let nullable: String = row.try_get(3)?;
            let key: String = row.try_get(4)?;
            table.columns.push(Column {
                name: row.try_get(1)?,
                data_type: row.try_get(2)?,
                nullable: nullable == "YES",
                primary_key: key == "PRI",
            });
        }
        Ok(())
    })
    .await?;

    each_row(conn, RELATIONS, db_name, MAX_RELATIONS, |row| {
        let table: String = row.try_get(0)?;
        if let Some(table) = catalog.table_mut(&table) {
            table.relations.push(Relation {
                column: row.try_get(1)?,
                ref_table: row.try_get(2)?,
                ref_column: row.try_get(3)?,
            });
        }
        Ok(())
    })
    .await?;
    Ok(catalog)
}

/// Runs one catalog query and hands each row to `on_row`. More than `max`
/// rows fails the whole catalog rather than showing part of it.
async fn each_row(
    conn: &mut PoolConnection<MySql>,
    sql: &'static str,
    db_name: &str,
    max: u64,
    mut on_row: impl FnMut(&MySqlRow) -> Result<(), sqlx::Error>,
) -> Result<(), EngineError> {
    let mut rows = sqlx::query(sql)
        .bind(db_name)
        .bind(max + 1)
        .fetch(&mut **conn);
    let mut seen = 0;
    while let Some(row) = rows.try_next().await.map_err(|e| read::query_error(&e))? {
        seen += 1;
        if seen > max {
            tracing::warn!(max, "project catalog is too large");
            return Err(EngineError::CatalogTooLarge);
        }
        on_row(&row).map_err(|_| EngineError::ColumnUnreadable)?;
    }
    Ok(())
}
