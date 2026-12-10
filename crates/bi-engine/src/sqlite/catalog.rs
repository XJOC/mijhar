//! The project's tables, columns and relations, read row by row from the
//! file's own schema. These queries are the engine's, not the user's, so they
//! name `sqlite_schema` and the pragma functions that the guard refuses a
//! query for. Tables SQLite keeps for itself (`sqlite_*`) are left out.

use futures_util::TryStreamExt;
use sqlx::Row;
use sqlx::Sqlite;
use sqlx::pool::PoolConnection;
use sqlx::sqlite::{SqlitePool, SqliteRow};
use tokio::time::{Instant, timeout_at};

use crate::EngineError;
use crate::explorer::{Catalog, Column, Relation, Table};
use crate::sqlite::{read, session};

/// Bounds on one catalog. A column takes about 100 bytes, so a full catalog
/// stays near 2 MB.
const MAX_TABLES: i64 = 1_000;
const MAX_COLUMNS: i64 = 20_000;
const MAX_RELATIONS: i64 = 5_000;

const TABLES: &str = "SELECT name, type FROM sqlite_schema \
     WHERE type IN ('table', 'view') AND substr(name, 1, 7) <> 'sqlite_' \
     ORDER BY name LIMIT ?";

/// `table_xinfo` lists the generated columns `SELECT *` returns, and a
/// virtual table's hidden ones (`hidden` 1), which it does not.
const COLUMNS: &str = "SELECT m.name, c.name, c.type, c.\"notnull\", c.pk \
     FROM sqlite_schema m, pragma_table_xinfo(m.name) c \
     WHERE m.type IN ('table', 'view') AND substr(m.name, 1, 7) <> 'sqlite_' \
     AND c.hidden IN (0, 2, 3) \
     ORDER BY m.name, c.cid LIMIT ?";

/// `to` is NULL when the key names a table and not its column: the table's
/// primary key then.
const RELATIONS: &str = "SELECT m.name, f.\"from\", f.\"table\", f.\"to\" \
     FROM sqlite_schema m, pragma_foreign_key_list(m.name) f \
     WHERE m.type = 'table' AND substr(m.name, 1, 7) <> 'sqlite_' \
     ORDER BY m.name, f.id, f.seq LIMIT ?";

/// A foreign key as the file spells it: SQLite compares table names without
/// regard to letter case, the explorer does not.
struct RawRelation {
    table: String,
    column: String,
    ref_table: String,
    ref_column: Option<String>,
}

pub(crate) async fn load(pool: &SqlitePool, deadline: Instant) -> Result<Catalog, EngineError> {
    let mut conn = read::acquire(pool, deadline).await?;
    let reading = async {
        session::stop_at(&mut conn, deadline)
            .await
            .map_err(|e| read::query_error(&e))?;
        read_catalog(&mut conn).await
    };
    let result = timeout_at(deadline, reading)
        .await
        .unwrap_or(Err(EngineError::QueryTimeout));
    read::release(conn, result.is_ok()).await;
    result
}

async fn read_catalog(conn: &mut PoolConnection<Sqlite>) -> Result<Catalog, EngineError> {
    let mut tables = Vec::new();
    each_row(conn, TABLES, MAX_TABLES, |row| {
        let kind: String = row.try_get(1)?;
        tables.push(Table {
            name: row.try_get(0)?,
            view: kind == "view",
            // SQLite keeps no estimate until `ANALYZE` has run, and a count
            // of a large table is a full scan.
            approx_rows: None,
            columns: Vec::new(),
            relations: Vec::new(),
        });
        Ok(())
    })
    .await?;
    let mut catalog = Catalog::new(tables);

    each_row(conn, COLUMNS, MAX_COLUMNS, |row| {
        let table: String = row.try_get(0)?;
        let declared: Option<String> = row.try_get(2)?;
        let pk: i64 = row.try_get(4)?;
        // A table created between the two queries is left out.
        if let Some(table) = catalog.table_mut(&table) {
            table.columns.push(Column {
                name: row.try_get(1)?,
                data_type: type_name(declared.as_deref().unwrap_or_default()),
                nullable: row.try_get::<i64, _>(3)? == 0,
                primary_key: pk > 0,
            });
        }
        Ok(())
    })
    .await?;

    let mut raw = Vec::new();
    each_row(conn, RELATIONS, MAX_RELATIONS, |row| {
        raw.push(RawRelation {
            table: row.try_get(0)?,
            column: row.try_get(1)?,
            ref_table: row.try_get(2)?,
            ref_column: row.try_get(3)?,
        });
        Ok(())
    })
    .await?;
    for relation in raw {
        attach(&mut catalog, relation);
    }
    Ok(catalog)
}

/// The declared type as the other engines name theirs: lower case, without
/// its size (`VARCHAR(255)` is `varchar`).
fn type_name(declared: &str) -> String {
    let name = declared.split('(').next().unwrap_or_default();
    name.trim().to_lowercase()
}

/// Puts the relation on its table, with the names the catalog spells. One
/// that leads to a table or a column the catalog does not have is dropped:
/// a jump there would lead nowhere.
fn attach(catalog: &mut Catalog, relation: RawRelation) {
    let RawRelation {
        table,
        column,
        ref_table,
        ref_column,
    } = relation;
    let Some(parent) = catalog
        .tables
        .iter()
        .find(|parent| parent.name.eq_ignore_ascii_case(&ref_table))
    else {
        return;
    };
    let ref_column = match ref_column {
        Some(named) => parent
            .columns
            .iter()
            .find(|column| column.name.eq_ignore_ascii_case(&named))
            .map(|column| column.name.clone()),
        None => {
            let mut keys = parent.columns.iter().filter(|column| column.primary_key);
            keys.next()
                .filter(|_| keys.next().is_none())
                .map(|key| key.name.clone())
        }
    };
    let (Some(ref_column), ref_table) = (ref_column, parent.name.clone()) else {
        return;
    };
    if let Some(table) = catalog.table_mut(&table) {
        table.relations.push(Relation {
            column,
            ref_table,
            ref_column,
        });
    }
}

/// Runs one catalog query and hands each row to `on_row`. More than `max`
/// rows fails the whole catalog rather than showing part of it.
async fn each_row(
    conn: &mut PoolConnection<Sqlite>,
    sql: &'static str,
    max: i64,
    mut on_row: impl FnMut(&SqliteRow) -> Result<(), sqlx::Error>,
) -> Result<(), EngineError> {
    let mut rows = sqlx::query(sql).bind(max + 1).fetch(&mut **conn);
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_declared_type_loses_its_size_and_its_case() {
        assert_eq!(type_name("VARCHAR(255)"), "varchar");
        assert_eq!(type_name("Decimal(10, 2)"), "decimal");
        assert_eq!(type_name("INTEGER"), "integer");
        assert_eq!(type_name("UNSIGNED BIG INT"), "unsigned big int");
        assert_eq!(type_name(""), "");
    }
}
