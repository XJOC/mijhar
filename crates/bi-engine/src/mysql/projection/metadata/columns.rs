use super::{
    DENIED, EngineError, GrantTable, MySql, PoolConnection, Projection, Server, keys, mariadb,
    mysql8, read,
};
use crate::explorer::{Column, Table};
use futures_util::TryStreamExt;
use sqlx::{Row, mysql::MySqlRow};

pub(super) struct Field<'a> {
    pub(super) position: u64,
    pub(super) name: &'a str,
    pub(super) data_type: &'a str,
    pub(super) column_type: &'a str,
    pub(super) nullable: &'a str,
    pub(super) ordinary: bool,
    pub(super) primary: bool,
}

fn decode<'a>(
    row: &'a MySqlRow,
    server: Server,
    db: &str,
    table: &str,
) -> Result<Field<'a>, EngineError> {
    if row.try_get::<&str, _>(0).map_err(|_| DENIED)? != db
        || row.try_get::<&str, _>(1).map_err(|_| DENIED)? != table
    {
        return Err(DENIED);
    }
    let extra = row.try_get(8).map_err(|_| DENIED)?;
    let expression = row.try_get(9).map_err(|_| DENIED)?;
    let ordinary = match server {
        Server::Mysql8 => mysql8::ordinary(extra, expression),
        Server::Maria11 => {
            mariadb::ordinary(extra, expression, row.try_get(10).map_err(|_| DENIED)?)
        }
    };
    let data_type = row.try_get(4).map_err(|_| DENIED)?;
    Ok(Field {
        position: row.try_get(2).map_err(|_| DENIED)?,
        name: row.try_get(3).map_err(|_| DENIED)?,
        data_type,
        column_type: row.try_get(5).map_err(|_| DENIED)?,
        nullable: row.try_get(6).map_err(|_| DENIED)?,
        ordinary: ordinary && server.supports(data_type),
        primary: row.try_get::<&str, _>(7).map_err(|_| DENIED)? == "PRI",
    })
}

// Only selected columns (at most 512) survive the current metadata row.
pub(super) struct Selection<'a> {
    grant: &'a GrantTable<'a>,
    last: u64,
    plan: Projection,
    primary: Vec<usize>,
    excluded_primary: bool,
}

impl<'a> Selection<'a> {
    pub(super) fn new(grant: &'a GrantTable<'a>) -> Self {
        Self {
            grant,
            last: 0,
            primary: Vec::new(),
            excluded_primary: false,
            plan: Projection {
                table: Table {
                    name: grant.name.to_owned(),
                    view: false,
                    approx_rows: None,
                    columns: Vec::new(),
                    relations: Vec::new(),
                },
                column_types: Vec::new(),
                positions: Vec::new(),
            },
        }
    }

    pub(super) fn push(&mut self, field: Field<'_>) -> Result<(), EngineError> {
        if field.position <= self.last || field.position > 20_000 {
            return Err(DENIED);
        }
        self.last = field.position;
        let Some(expected) = self.grant.columns.iter().find(|c| c.name == field.name) else {
            self.excluded_primary |= field.primary;
            return Ok(());
        };
        let columns = &mut self.plan.table.columns;
        if !field.ordinary
            || field.column_type != expected.column_type
            || field.column_type.split(['(', ' ']).next() != Some(field.data_type)
            || columns.iter().any(|c| c.name == field.name)
        {
            return Err(DENIED);
        }
        let nullable = match field.nullable {
            "YES" => true,
            "NO" => false,
            _ => return Err(DENIED),
        };
        if field.primary {
            self.primary.push(columns.len());
        }
        columns.push(Column {
            name: field.name.to_owned(),
            data_type: field.data_type.to_owned(),
            nullable,
            primary_key: false,
        });
        self.plan.column_types.push(field.column_type.to_owned());
        self.plan.positions.push(field.position);
        Ok(())
    }

    pub(super) fn has_primary(&self) -> bool {
        !self.excluded_primary && !self.primary.is_empty()
    }

    pub(super) fn mark_key(&mut self, visible: bool, key: &keys::Key) {
        let columns = &mut self.plan.table.columns;
        if visible && !self.excluded_primary && key.matches(columns, &self.primary) {
            for &i in &self.primary {
                columns[i].primary_key = true;
            }
        }
    }

    pub(super) fn finish(self) -> Result<Projection, EngineError> {
        if self.grant.columns.is_empty()
            || self.plan.table.columns.len() != self.grant.columns.len()
        {
            return Err(DENIED);
        }
        Ok(self.plan)
    }
}

pub(super) async fn load<'a>(
    conn: &mut PoolConnection<MySql>,
    db: &str,
    grant: &'a GrantTable<'a>,
    server: Server,
) -> Result<Selection<'a>, EngineError> {
    let query = match server {
        Server::Mysql8 => mysql8::COLUMNS,
        Server::Maria11 => mariadb::COLUMNS,
    };
    let mut rows = sqlx::query(query)
        .bind(db)
        .bind(grant.name)
        .persistent(false)
        .fetch(&mut **conn);
    let mut selection = Selection::new(grant);
    while let Some(row) = rows.try_next().await.map_err(|e| read::query_error(&e))? {
        selection.push(decode(&row, server, db, grant.name)?)?;
    }
    Ok(selection)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::explorer::selected::GrantColumn;
    use crate::mysql::projection::lock;

    #[test]
    fn selected_position_counts_unselected_columns_before_it() {
        let grant = GrantTable {
            name: "locked_data",
            columns: &[GrantColumn {
                name: "city",
                column_type: "varchar(80)",
            }],
        };
        let inspect = |names: [&str; 2]| {
            let mut selection = Selection::new(&grant);
            for (position, name) in (1..).zip(names) {
                selection
                    .push(Field {
                        position,
                        name,
                        data_type: "varchar",
                        column_type: "varchar(80)",
                        nullable: "YES",
                        ordinary: true,
                        primary: false,
                    })
                    .unwrap();
            }
            selection.finish().unwrap()
        };
        let before = inspect(["city", "phone"]);
        let after = inspect(["old_city", "city"]);
        assert_eq!(before.table, after.table);
        assert_eq!(before.column_types, after.column_types);
        assert_eq!(before.positions, [1]);
        assert_eq!(after.positions, [2]);
        assert_eq!(lock::verify(&before, &after), Err(DENIED));
    }
}
