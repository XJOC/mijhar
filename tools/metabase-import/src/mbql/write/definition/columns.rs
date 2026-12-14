//! The tables of the question and the columns that name them. A column is a
//! table's own name and the column's: the builder has no aliases, so a join
//! the question gave another name stands for its table.

use bi_store::builder::{ColumnRef, Join, JoinKind, TableColumn};

use super::{Draft, Unfit};
use crate::mbql::ast::{Expr, FieldRef, FieldTarget, Join as MbqlJoin, Strategy, Via};
use crate::mbql::catalog::{Catalog, FieldInfo};
use crate::mbql::refusal::Refusal;

use super::super::live_table;
use super::super::scope::JSON_KEY_ARROW;

impl Draft<'_, '_> {
    /// The stage's own joins, in its order. Each reads a table that is not
    /// yet in the question, from a table that already is.
    pub(super) fn explicit_joins(&mut self) -> Result<(), Unfit> {
        let catalog = self.scope.catalog;
        let stage_joins = self.scope.joins;
        for join in stage_joins {
            let name = live_table(catalog, join.table)?.to_owned();
            if self.reads(&name) {
                return Err(Unfit::Shape("a table that is in the question twice"));
            }
            if self
                .aliases
                .insert(join.alias.clone(), name.clone())
                .is_some()
            {
                return Err(Unfit::Shape("a join alias that repeats another name"));
            }
            let written = self.join_on(join, name)?;
            self.joins.push(written);
        }
        Ok(())
    }

    fn reads(&self, table: &str) -> bool {
        self.base == table || self.joins.iter().any(|j| j.table == table)
    }

    fn join_on(&self, join: &MbqlJoin, table: String) -> Result<Join, Unfit> {
        let [(left, right)] = join.conditions.as_slice() else {
            return Err(Unfit::Shape("a join on more than one pair of columns"));
        };
        let (Expr::Field(left), Expr::Field(right)) = (left, right) else {
            return Err(Unfit::Shape(
                "a join that compares a column with a constant",
            ));
        };
        let ours = |f: &FieldRef| f.join_alias.as_deref() == Some(join.alias.as_str());
        let (this, other) = match (ours(left), ours(right)) {
            (true, false) => (left, right),
            (false, true) => (right, left),
            _ => return Err(Unfit::Shape("a join that does not compare its own table")),
        };
        if [this, other]
            .iter()
            .any(|f| f.via.is_some() || f.unit.is_some())
        {
            return Err(Unfit::Shape(
                "a join on a column that is not a plain column",
            ));
        }
        let catalog = self.scope.catalog;
        let (this_column, other_column) = (plain_info(catalog, this)?, plain_info(catalog, other)?);
        // `from` is the base table or a join written before this one.
        let from = self.table_of_plain(other)?;
        if from != self.base && !self.joins.iter().any(|j| j.table == from) {
            return Err(Unfit::Shape(
                "a join that starts from a table joined after it",
            ));
        }
        Ok(Join {
            table,
            kind: match join.strategy {
                Strategy::Left => JoinKind::Left,
                Strategy::Inner => JoinKind::Inner,
            },
            from,
            column: other_column.name.clone(),
            ref_column: this_column.name.clone(),
            comparison: Default::default(),
            and: Vec::new(),
        })
    }

    /// The table a column without a foreign key is in.
    fn table_of_plain(&self, field: &FieldRef) -> Result<String, Unfit> {
        match &field.join_alias {
            None => Ok(self.base.clone()),
            Some(alias) => self
                .aliases
                .get(alias)
                .cloned()
                .ok_or(Unfit::Shape("a join alias the stage does not declare")),
        }
    }

    /// A column of a table in the question, with the join its foreign key
    /// asks for added when there is one. A date unit is the caller's to read.
    pub(super) fn column(&mut self, field: &FieldRef) -> Result<ColumnRef, Unfit> {
        let catalog = self.scope.catalog;
        let info = plain_info(catalog, field)?;
        let table = match (&field.via, &field.join_alias) {
            (Some(via), None) => self.implicit(via, info)?,
            (None, _) => self.table_of_plain(field)?,
            (Some(_), Some(_)) => {
                return Err(Unfit::Shape(
                    "a column with both a join alias and a foreign key",
                ));
            }
        };
        Ok(ColumnRef::Table(TableColumn {
            table,
            name: info.name.clone(),
        }))
    }

    /// The table a foreign key leads to, joined on its first use. The
    /// builder writes it as a `left` join, as the translator does.
    fn implicit(&mut self, via: &Via, info: &FieldInfo) -> Result<String, Unfit> {
        let catalog = self.scope.catalog;
        let key = catalog
            .field(via.field)
            .ok_or(Refusal::UnknownField(via.field))?;
        let target = key
            .target
            .and_then(|id| catalog.field(id))
            .ok_or(Refusal::NoForeignKeyTarget(via.field))?;
        let table = target
            .table_name
            .clone()
            .ok_or(Refusal::NoForeignKeyTarget(via.field))?;
        if target.table.is_none() || target.table != info.table {
            return Err(Unfit::Shape("a column outside its foreign key's table"));
        }
        let from = match &via.join_alias {
            None => self.base.clone(),
            Some(alias) => self
                .aliases
                .get(alias)
                .cloned()
                .ok_or(Unfit::Shape("a join alias the stage does not declare"))?,
        };
        let join = Join {
            table: table.clone(),
            kind: JoinKind::Left,
            from,
            column: key.name.clone(),
            ref_column: target.name.clone(),
            comparison: Default::default(),
            and: Vec::new(),
        };
        match self.joins.iter().find(|j| j.table == table) {
            Some(same) if *same == join => {}
            Some(_) => return Err(Unfit::Shape("a table that is in the question twice")),
            None if self.base == table => {
                return Err(Unfit::Shape("a table that is in the question twice"));
            }
            None => self.joins.push(join),
        }
        Ok(table)
    }
}

/// The column's entry in `fields.json`, refused when it is not a plain
/// column the builder can name.
pub(super) fn plain_info<'c>(
    catalog: &'c Catalog,
    field: &FieldRef,
) -> Result<&'c FieldInfo, Unfit> {
    let FieldTarget::Id(id) = field.target else {
        return Err(Unfit::Shape("a column named instead of numbered"));
    };
    let info = catalog.field(id).ok_or(Refusal::UnknownField(id))?;
    if info.name.contains(JSON_KEY_ARROW) {
        return Err(Unfit::Shape("a column inside a JSON value"));
    }
    Ok(info)
}
