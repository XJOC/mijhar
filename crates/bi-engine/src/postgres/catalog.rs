//! The project's tables, columns and relations, read from `pg_catalog` row by
//! row. Every query names the project's schema through a bound value, so
//! another schema of the same database never shows, even when the reader
//! user may see it. A table the user cannot `SELECT` is left out: it would
//! only fail when opened.

use futures_util::TryStreamExt;
use sqlx::pool::PoolConnection;
use sqlx::postgres::{PgPool, PgRow};
use sqlx::{Postgres, Row};
use tokio::time::{Instant, timeout_at};

use crate::EngineError;
use crate::explorer::{Catalog, Column, Relation, Table};
use crate::postgres::read;

/// Bounds on one catalog. A column takes about 100 bytes, so a full catalog
/// stays near 2 MB.
const MAX_TABLES: i64 = 1_000;
const MAX_COLUMNS: i64 = 20_000;
const MAX_RELATIONS: i64 = 5_000;

/// Ordinary, partitioned and foreign tables, views and materialized views.
/// `reltuples` is -1 for a table the server has not analyzed yet, and 0 for
/// a view.
const TABLES: &str = "SELECT c.relname::text, c.relkind::text, c.reltuples::bigint \
     FROM pg_catalog.pg_class c \
     JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace \
     WHERE n.nspname = $1 AND c.relkind IN ('r', 'p', 'f', 'v', 'm') \
     AND pg_catalog.has_table_privilege(c.oid, 'SELECT') \
     ORDER BY c.relname LIMIT $2";

const COLUMNS: &str = "SELECT c.relname::text, a.attname::text, \
     pg_catalog.format_type(a.atttypid, NULL)::text, NOT a.attnotnull, \
     EXISTS (SELECT 1 FROM pg_catalog.pg_index i \
             WHERE i.indrelid = c.oid AND i.indisprimary AND a.attnum = ANY (i.indkey)) \
     FROM pg_catalog.pg_attribute a \
     JOIN pg_catalog.pg_class c ON c.oid = a.attrelid \
     JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace \
     WHERE n.nspname = $1 AND c.relkind IN ('r', 'p', 'f', 'v', 'm') \
     AND a.attnum > 0 AND NOT a.attisdropped \
     AND pg_catalog.has_table_privilege(c.oid, 'SELECT') \
     ORDER BY c.relname, a.attnum LIMIT $2";

/// Only relations inside the project's schema: another schema cannot be
/// browsed, so a jump there would lead nowhere.
const RELATIONS: &str = "SELECT c.relname::text, a.attname::text, rc.relname::text, \
     ra.attname::text \
     FROM pg_catalog.pg_constraint k \
     JOIN pg_catalog.pg_class c ON c.oid = k.conrelid \
     JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace \
     JOIN pg_catalog.pg_class rc ON rc.oid = k.confrelid \
     JOIN pg_catalog.pg_namespace rn ON rn.oid = rc.relnamespace \
     CROSS JOIN LATERAL unnest(k.conkey, k.confkey) WITH ORDINALITY AS u(num, refnum, ord) \
     JOIN pg_catalog.pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.num \
     JOIN pg_catalog.pg_attribute ra ON ra.attrelid = k.confrelid AND ra.attnum = u.refnum \
     WHERE k.contype = 'f' AND n.nspname = $1 AND rn.nspname = $1 \
     ORDER BY c.relname, k.conname, u.ord LIMIT $2";

pub(crate) async fn load(
    pool: &PgPool,
    schema: &str,
    deadline: Instant,
) -> Result<Catalog, EngineError> {
    let mut conn = read::acquire(pool, deadline).await?;
    let result = timeout_at(deadline, read_catalog(&mut conn, schema))
        .await
        .unwrap_or(Err(EngineError::QueryTimeout));
    if result.is_err() {
        read::discard(conn).await;
    }
    result
}

async fn read_catalog(
    conn: &mut PoolConnection<Postgres>,
    schema: &str,
) -> Result<Catalog, EngineError> {
    let mut tables = Vec::new();
    each_row(conn, TABLES, schema, MAX_TABLES, |row| {
        let kind: String = row.try_get(1)?;
        let rows: i64 = row.try_get(2)?;
        let view = kind == "v";
        tables.push(Table {
            name: row.try_get(0)?,
            view,
            approx_rows: if view { None } else { u64::try_from(rows).ok() },
            columns: Vec::new(),
            relations: Vec::new(),
        });
        Ok(())
    })
    .await?;
    let mut catalog = Catalog::new(tables);

    each_row(conn, COLUMNS, schema, MAX_COLUMNS, |row| {
        let table: String = row.try_get(0)?;
        // A table created between the two queries is left out.
        if let Some(table) = catalog.table_mut(&table) {
            table.columns.push(Column {
                name: row.try_get(1)?,
                data_type: row.try_get(2)?,
                nullable: row.try_get(3)?,
                primary_key: row.try_get(4)?,
            });
        }
        Ok(())
    })
    .await?;

    each_row(conn, RELATIONS, schema, MAX_RELATIONS, |row| {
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
    conn: &mut PoolConnection<Postgres>,
    sql: &'static str,
    schema: &str,
    max: i64,
    mut on_row: impl FnMut(&PgRow) -> Result<(), sqlx::Error>,
) -> Result<(), EngineError> {
    let mut rows = sqlx::query(sql)
        .bind(schema)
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
