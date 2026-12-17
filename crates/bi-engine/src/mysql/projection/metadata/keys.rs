use super::{EngineError, MySql, PoolConnection, read};
use crate::explorer::Column;
use futures_util::TryStreamExt;
use sqlx::Row;
use std::collections::BTreeSet;

// Column grants can hide the tail of an index. Require a direct SELECT
// covering the table before treating the visible index as exhaustive.
const KEY: &str = "SELECT s.TABLE_SCHEMA,s.TABLE_NAME,CAST(s.SEQ_IN_INDEX AS UNSIGNED),s.COLUMN_NAME,
    CAST(s.SUB_PART AS UNSIGNED), s.INDEX_NAME
    FROM information_schema.STATISTICS s
    WHERE s.TABLE_SCHEMA=? AND s.TABLE_NAME=? AND s.INDEX_NAME='PRIMARY'
    AND s.NON_UNIQUE=0 AND LENGTH(CURRENT_USER()) - LENGTH(REPLACE(CURRENT_USER(),'@',''))=1
    AND (
      EXISTS (SELECT 1 FROM information_schema.SCHEMA_PRIVILEGES p
        WHERE CAST(p.TABLE_SCHEMA AS BINARY) IN (CAST(s.TABLE_SCHEMA AS BINARY), CAST(? AS BINARY))
        AND p.PRIVILEGE_TYPE='SELECT'
        AND CAST(p.GRANTEE AS BINARY)=CAST(CONCAT(QUOTE(SUBSTRING_INDEX(CURRENT_USER(),'@',1)),'@',QUOTE(SUBSTRING_INDEX(CURRENT_USER(),'@',-1))) AS BINARY))
      OR EXISTS (SELECT 1 FROM information_schema.TABLE_PRIVILEGES p
        WHERE CAST(p.TABLE_SCHEMA AS BINARY)=CAST(s.TABLE_SCHEMA AS BINARY)
        AND CAST(p.TABLE_NAME AS BINARY)=CAST(s.TABLE_NAME AS BINARY)
        AND p.PRIVILEGE_TYPE='SELECT'
        AND CAST(p.GRANTEE AS BINARY)=CAST(CONCAT(QUOTE(SUBSTRING_INDEX(CURRENT_USER(),'@',1)),'@',QUOTE(SUBSTRING_INDEX(CURRENT_USER(),'@',-1))) AS BINARY)))
    ORDER BY s.SEQ_IN_INDEX LIMIT 17";

// Database grants may retain wildcard escapes. Compare the encoded name
// byte for byte without interpreting arbitrary grant patterns as LIKE.
pub(super) fn escaped_schema(db: &str) -> String {
    db.replace('_', r"\_").replace('%', r"\%")
}

#[derive(Default)]
pub(super) struct Key {
    names: BTreeSet<String>,
    invalid: bool,
}

impl Key {
    pub(super) fn part(&mut self, position: u64, name: &str) {
        // InnoDB permits at most 16 parts.
        if position != self.names.len() as u64 + 1
            || position > 16
            || !self.names.insert(name.to_owned())
        {
            self.invalid = true;
        }
    }

    pub(super) fn matches(&self, columns: &[Column], primary: &[usize]) -> bool {
        !self.invalid
            && !self.names.is_empty()
            && self.names.len() == primary.len()
            && primary
                .iter()
                .all(|&i| self.names.contains(&columns[i].name))
    }
}

pub(super) async fn load(
    conn: &mut PoolConnection<MySql>,
    db: &str,
    table: &str,
) -> Result<(bool, Key), EngineError> {
    let mut rows = sqlx::query(KEY)
        .bind(db)
        .bind(table)
        .bind(escaped_schema(db))
        .persistent(false)
        .fetch(&mut **conn);
    let mut key = Key::default();
    while let Some(row) = rows.try_next().await.map_err(|e| read::query_error(&e))? {
        if row.try_get::<&str, _>(0).ok() != Some(db)
            || row.try_get::<&str, _>(1).ok() != Some(table)
            || !matches!(row.try_get::<Option<u64>, _>(4), Ok(None))
            || row.try_get::<&str, _>(5).ok() != Some("PRIMARY")
        {
            key.invalid = true;
        }
        match (row.try_get(2), row.try_get(3)) {
            (Ok(position), Ok(name)) => key.part(position, name),
            _ => key.invalid = true,
        }
    }
    Ok((!key.names.is_empty(), key))
}
