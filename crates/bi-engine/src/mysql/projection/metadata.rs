//! Fresh evidence on the connection held by the projection lock.
mod columns;
mod keys;
mod mariadb;
mod mysql8;
#[cfg(test)]
mod tests;

use super::{Projection, descriptor::selectable};
use crate::{EngineError, explorer::selected::GrantTable, mysql::read};
use futures_util::TryStreamExt;
use sqlx::{MySql, Row, pool::PoolConnection};

const DENIED: EngineError = EngineError::ExplorerUnknownTable;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Server {
    Mysql8,
    Maria11,
}

impl Server {
    fn supports(self, ty: &str) -> bool {
        matches!(
            ty,
            "tinyint"
                | "int"
                | "bigint"
                | "decimal"
                | "double"
                | "bit"
                | "date"
                | "datetime"
                | "timestamp"
                | "varchar"
                | "text"
                | "longtext"
        ) || (self == Self::Mysql8 && ty == "json")
    }
}

fn server(
    version: &str,
    comment: &str,
    current: &str,
    db: &str,
    case: u64,
) -> Result<Server, EngineError> {
    if db.is_empty() || current != db || case != 0 {
        return Err(DENIED);
    }
    let mut parts = version.split('-');
    let mut numbers = parts.next().ok_or(DENIED)?.split('.');
    let major = numbers.next();
    for _ in 0..2 {
        if !numbers
            .next()
            .is_some_and(|s| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit()))
        {
            return Err(DENIED);
        }
    }
    if numbers.next().is_some() {
        return Err(DENIED);
    }
    match (major, parts.next()) {
        (Some("8"), None | Some("commercial") | Some("debug")) if comment.starts_with("MySQL") => {
            Ok(Server::Mysql8)
        }
        (Some("11"), Some("MariaDB")) => Ok(Server::Maria11),
        _ => Err(DENIED),
    }
}

const SESSION: &str =
    "SELECT VERSION(), @@version_comment, DATABASE(), CAST(@@lower_case_table_names AS UNSIGNED),
    CAST(@@character_set_client AS CHAR), CAST(@@character_set_connection AS CHAR), CAST(@@character_set_results AS CHAR)";

async fn session(conn: &mut PoolConnection<MySql>, db: &str) -> Result<Server, EngineError> {
    let row = sqlx::query(SESSION)
        .persistent(false)
        .fetch_one(&mut **conn)
        .await
        .map_err(|e| read::query_error(&e))?;
    for index in 4..7 {
        if row.try_get::<&str, _>(index).map_err(|_| DENIED)? != "utf8mb4" {
            return Err(DENIED);
        }
    }
    server(
        row.try_get(0).map_err(|_| DENIED)?,
        row.try_get(1).map_err(|_| DENIED)?,
        row.try_get(2).map_err(|_| DENIED)?,
        db,
        row.try_get(3).map_err(|_| DENIED)?,
    )
}

async fn base_table(
    conn: &mut PoolConnection<MySql>,
    db: &str,
    name: &str,
    server: Server,
) -> Result<(), EngineError> {
    let query = match server {
        Server::Mysql8 => mysql8::TABLE,
        Server::Maria11 => mariadb::TABLE,
    };
    let mut rows = sqlx::query(query)
        .bind(db)
        .bind(name)
        .persistent(false)
        .fetch(&mut **conn);
    let row = rows
        .try_next()
        .await
        .map_err(|e| read::query_error(&e))?
        .ok_or(DENIED)?;
    for (index, expected) in [db, name, "BASE TABLE", "InnoDB"].into_iter().enumerate() {
        if row.try_get::<&str, _>(index).map_err(|_| DENIED)? != expected {
            return Err(DENIED);
        }
    }
    if rows
        .try_next()
        .await
        .map_err(|e| read::query_error(&e))?
        .is_some()
    {
        return Err(DENIED);
    }
    Ok(())
}

pub(crate) async fn inspect(
    conn: &mut PoolConnection<MySql>,
    db: &str,
    grant: &GrantTable<'_>,
) -> Result<Projection, EngineError> {
    let server = session(conn, db).await?;
    base_table(conn, db, grant.name, server).await?;
    let mut selection = columns::load(conn, db, grant, server).await?;
    if selection.has_primary() {
        let (visible, key) = keys::load(conn, db, grant.name).await?;
        selection.mark_key(visible, &key);
    }
    let plan = selection.finish()?;
    let fields = &plan.table.columns;
    if fields.len() != plan.column_types.len()
        || fields
            .iter()
            .zip(&plan.column_types)
            .any(|(field, physical)| !selectable(&field.data_type, physical))
    {
        return Err(DENIED);
    }
    Ok(plan)
}

pub(super) mod choices;
