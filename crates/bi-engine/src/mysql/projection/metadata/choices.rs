use super::{
    DENIED, EngineError, MySql, PoolConnection, Server, mariadb, mysql8, read, selectable, session,
};
use crate::explorer::selected::{ChoiceColumn, ChoiceTable, choice_identifier, choice_type};
use futures_util::TryStreamExt;
use sqlx::{MySqlPool, Row, mysql::MySqlRow};
use tokio::time::{Instant, timeout_at};

// Each batch has a sentinel row. Count even objects that cannot be offered.
const TABLES: &str = "SELECT TABLE_SCHEMA, TABLE_NAME, TABLE_TYPE, ENGINE
    FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?
    ORDER BY BINARY TABLE_NAME LIMIT 1001";
const MARIA_TABLES: &str = "SELECT TABLE_SCHEMA, TABLE_NAME, TABLE_TYPE, ENGINE
    FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TEMPORARY = 'N'
    ORDER BY BINARY TABLE_NAME LIMIT 1001";

// Verify the table again alongside its fields so a replacement view between
// batches cannot inherit an earlier base table's eligibility.
// Only null, empty and nonempty matter for generation expressions.
macro_rules! columns {
    ($generated:literal, $temporary:literal) => {
        concat!("SELECT c.TABLE_SCHEMA, c.TABLE_NAME, CAST(c.ORDINAL_POSITION AS UNSIGNED),
        c.COLUMN_NAME, c.DATA_TYPE, c.COLUMN_TYPE, c.IS_NULLABLE, c.EXTRA,
        LEFT(c.GENERATION_EXPRESSION, 1)", $generated, ", t.TABLE_TYPE, t.ENGINE
        FROM information_schema.COLUMNS c JOIN information_schema.TABLES t
        ON BINARY t.TABLE_SCHEMA = BINARY c.TABLE_SCHEMA AND BINARY t.TABLE_NAME = BINARY c.TABLE_NAME
        WHERE c.TABLE_SCHEMA = ? AND t.TABLE_SCHEMA = ?", $temporary,
        " ORDER BY BINARY c.TABLE_NAME, c.ORDINAL_POSITION LIMIT 20001")
    };
}

#[derive(Default)]
struct Work {
    tables: usize,
    columns: usize,
    bytes: usize,
}

impl Work {
    fn table(&mut self) -> Result<(), EngineError> {
        self.tables += 1;
        if self.tables > 1_000 {
            return Err(EngineError::CatalogTooLarge);
        }
        Ok(())
    }

    fn column(&mut self) -> Result<(), EngineError> {
        self.columns += 1;
        if self.columns > 20_000 {
            return Err(EngineError::CatalogTooLarge);
        }
        Ok(())
    }

    // Include owned descriptors and their variable-length text even for rejected fields.
    fn charge(&mut self, bytes: usize) -> Result<(), EngineError> {
        self.bytes = self
            .bytes
            .checked_add(bytes)
            .filter(|&n| n <= 8 * 1024 * 1024)
            .ok_or(EngineError::CatalogTooLarge)?;
        Ok(())
    }
}

pub(crate) async fn choices(
    pool: &MySqlPool,
    db: &str,
    deadline: Instant,
) -> Result<Vec<ChoiceTable>, EngineError> {
    let mut conn = super::super::acquire(pool, deadline).await?;
    timeout_at(deadline, async {
        let server = session(&mut conn, db).await?;
        let mut work = Work::default();
        let mut tables = tables(&mut conn, db, server, &mut work).await?;
        fields(&mut conn, db, server, &mut work, &mut tables).await?;
        tables.retain(|table| !table.columns.is_empty());
        Ok(tables)
    })
    .await
    .map_err(|_| EngineError::QueryTimeout)?
}

fn text(row: &MySqlRow, i: usize) -> Result<&str, EngineError> {
    row.try_get(i).map_err(|_| DENIED)
}

fn base(row: &MySqlRow, i: usize) -> Result<bool, EngineError> {
    Ok(text(row, i)? == "BASE TABLE"
        && row.try_get::<Option<&str>, _>(i + 1).map_err(|_| DENIED)? == Some("InnoDB"))
}

async fn tables(
    conn: &mut PoolConnection<MySql>,
    db: &str,
    server: Server,
    work: &mut Work,
) -> Result<Vec<ChoiceTable>, EngineError> {
    let query = match server {
        Server::Mysql8 => TABLES,
        Server::Maria11 => MARIA_TABLES,
    };
    let mut rows = sqlx::query(query)
        .bind(db)
        .persistent(false)
        .fetch(&mut **conn);
    let mut result = Vec::<ChoiceTable>::new();
    while let Some(row) = rows.try_next().await.map_err(|e| read::query_error(&e))? {
        work.table()?;
        let name = text(&row, 1)?;
        work.charge(name.len() + size_of::<ChoiceTable>())?;
        if text(&row, 0)? != db {
            return Err(DENIED);
        }
        if !base(&row, 2)? || !choice_identifier(name) {
            continue;
        }
        if result.last().is_some_and(|t| t.name.as_str() >= name) {
            return Err(DENIED);
        }
        result.push(ChoiceTable {
            name: name.into(),
            columns: Vec::new(),
        });
    }
    Ok(result)
}

async fn fields(
    conn: &mut PoolConnection<MySql>,
    db: &str,
    server: Server,
    work: &mut Work,
    tables: &mut [ChoiceTable],
) -> Result<(), EngineError> {
    let query = match server {
        Server::Mysql8 => columns!(", NULL", ""),
        Server::Maria11 => columns!(", c.IS_GENERATED", " AND t.TEMPORARY = 'N'"),
    };
    let mut rows = sqlx::query(query)
        .bind(db)
        .bind(db)
        .persistent(false)
        .fetch(&mut **conn);
    let mut last = None;
    while let Some(row) = rows.try_next().await.map_err(|e| read::query_error(&e))? {
        work.column()?;
        let table = text(&row, 1)?;
        let name = text(&row, 3)?;
        let physical = text(&row, 5)?;
        work.charge(size_of::<ChoiceColumn>() + name.len() + physical.len())?;
        if text(&row, 0)? != db {
            return Err(DENIED);
        }
        let Ok(index) = tables.binary_search_by(|t| t.name.as_str().cmp(table)) else {
            continue;
        };
        let position: u64 = row.try_get(2).map_err(|_| DENIED)?;
        if !base(&row, 10)? || !(1..=20_000).contains(&position) || last >= Some((index, position))
        {
            return Err(DENIED);
        }
        last = Some((index, position));
        if !choice_identifier(name) || !choice_type(physical) || !eligible(&row, server, physical)?
        {
            continue;
        }
        let columns = &mut tables[index].columns;
        if columns.iter().any(|c| c.name == name) {
            return Err(DENIED);
        }
        columns.push(ChoiceColumn {
            name: name.into(),
            column_type: physical.into(),
        });
    }
    Ok(())
}

fn eligible(row: &MySqlRow, server: Server, physical: &str) -> Result<bool, EngineError> {
    let data = text(row, 4)?;
    let extra = text(row, 7)?;
    let expression = row.try_get(8).map_err(|_| DENIED)?;
    let ordinary = match server {
        Server::Mysql8 => mysql8::ordinary(extra, expression),
        Server::Maria11 => {
            mariadb::ordinary(extra, expression, row.try_get(9).map_err(|_| DENIED)?)
        }
    };
    Ok(ordinary
        && matches!(text(row, 6)?, "YES" | "NO")
        && server.supports(data)
        && selectable(data, physical))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn limits_apply_before_filtering_and_never_truncate() {
        let mut work = Work::default();
        for _ in 0..1_000 {
            work.table().unwrap();
        }
        assert_eq!(work.table(), Err(EngineError::CatalogTooLarge));
        for _ in 0..20_000 {
            work.column().unwrap();
        }
        assert_eq!(work.column(), Err(EngineError::CatalogTooLarge));
        work.charge(8 * 1024 * 1024 - 1).unwrap();
        work.charge(1).unwrap();
        assert_eq!(work.charge(1), Err(EngineError::CatalogTooLarge));
        assert_eq!(work.charge(usize::MAX), Err(EngineError::CatalogTooLarge));
    }
}
