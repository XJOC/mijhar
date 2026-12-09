//! What a stage's columns can mean: the table or inline query it reads,
//! the joins it declares, and the implicit joins its columns need. Turning
//! a column reference into `` `qualifier`.`column` `` is done here, once.

use super::coltype::ColType;
use super::ident::{quote, text};
use crate::mbql::ast::{FieldRef, FieldTarget, Join, NamedExpr, Via};
use crate::mbql::catalog::{Catalog, FieldInfo};
use crate::mbql::refusal::Refusal;

/// A column of a stage's result.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct OutCol {
    pub(crate) name: String,
    pub(crate) ty: ColType,
}

/// What the stage reads from.
#[derive(Debug)]
pub(super) enum Base {
    Table {
        id: i64,
        name: String,
        /// What the stage's columns are qualified with: `name`, unless a
        /// join already uses it.
        alias: String,
    },
    /// A query in parentheses under `alias`. `columns` is `None` when the
    /// query is a SQL question, whose columns the export does not list.
    Inline {
        sql: String,
        alias: String,
        columns: Option<Vec<OutCol>>,
    },
}

/// A column as SQL, with the kind of value it holds.
#[derive(Debug, Clone)]
pub(super) struct Sql {
    pub(super) text: String,
    pub(super) ty: ColType,
}

/// A join a column's `source-field` asks for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct ImplicitJoin {
    pub(super) alias: String,
    pub(super) table: String,
    pub(super) left: String,
    pub(super) right: String,
}

pub(super) struct Scope<'a> {
    pub(super) catalog: &'a Catalog,
    pub(super) base: Base,
    pub(super) joins: &'a [Join],
    pub(super) expressions: &'a [NamedExpr],
    pub(super) implicit: Vec<ImplicitJoin>,
    /// How many expressions are being rendered inside each other.
    pub(super) depth: usize,
}

impl Scope<'_> {
    pub(super) fn field(&mut self, field: &FieldRef) -> Result<Sql, Refusal> {
        let (qualifier, name, known) = match &field.target {
            FieldTarget::Id(id) => self.numbered(*id, field)?,
            FieldTarget::Name(name) => self.named(name, field)?,
        };
        let hint = field.base_type.as_deref().map(ColType::of);
        let ty = hint.or(known).unwrap_or(ColType::Other);
        let column = match (&field.target, name.split_once(JSON_KEY_ARROW)) {
            (FieldTarget::Id(_), Some((json_column, path))) => {
                if ty != ColType::Text {
                    return Err(Refusal::Cannot("a column inside a JSON value"));
                }
                json_text(&qualifier, json_column, path)?
            }
            _ => format!("{qualifier}.{}", quote(&name)?),
        };
        Ok(match field.unit {
            Some(unit) => Sql {
                text: super::bucket::of(&column, unit),
                ty: ColType::Date,
            },
            None => Sql { text: column, ty },
        })
    }

    /// The qualifier, the column's name and its type from `fields.json`.
    fn numbered(
        &mut self,
        id: i64,
        field: &FieldRef,
    ) -> Result<(String, String, Option<ColType>), Refusal> {
        let info = self.catalog.field(id).ok_or(Refusal::UnknownField(id))?;
        let qualifier = match (&field.via, &field.join_alias) {
            (Some(_), Some(_)) => {
                return Err(Refusal::Cannot(
                    "a column with both a join alias and a source field",
                ));
            }
            (Some(via), None) => self.implicit_join(via, info)?,
            (None, Some(alias)) => self.explicit_join(alias, info)?,
            (None, None) => self.on_base(info)?,
        };
        let known = info.base_type.as_deref().map(ColType::of);
        Ok((qualifier, info.name.clone(), known))
    }

    fn named(
        &self,
        name: &str,
        field: &FieldRef,
    ) -> Result<(String, String, Option<ColType>), Refusal> {
        if field.via.is_some() || field.join_alias.is_some() {
            return Err(Refusal::Cannot("a named column with a join"));
        }
        let Base::Inline { alias, columns, .. } = &self.base else {
            return Err(Refusal::Cannot(
                "a column named instead of numbered, on a table",
            ));
        };
        let known = match columns {
            Some(columns) => {
                let found = columns.iter().find(|c| c.name == name);
                Some(
                    found
                        .ok_or_else(|| Refusal::UnknownColumn(name.to_owned()))?
                        .ty,
                )
            }
            None => None,
        };
        Ok((quote(alias)?, name.to_owned(), known))
    }

    pub(super) fn on_base(&self, info: &FieldInfo) -> Result<String, Refusal> {
        match (&self.base, info.table) {
            (Base::Table { id, alias, .. }, Some(table)) if *id == table => quote(alias),
            _ => Err(Refusal::Cannot("a column of another table, without a join")),
        }
    }

    pub(super) fn explicit_join(&self, alias: &str, info: &FieldInfo) -> Result<String, Refusal> {
        let join = self
            .joins
            .iter()
            .find(|j| j.alias == alias)
            .ok_or(Refusal::Cannot("a join alias the stage does not declare"))?;
        if info.table != Some(join.table) {
            return Err(Refusal::Cannot("a column that is not in its join's table"));
        }
        quote(alias)
    }

    /// The foreign key `via` names and the column it points at.
    pub(super) fn foreign_key(&self, via: &Via, info: &FieldInfo) -> Result<ForeignKey, Refusal> {
        let fk = self
            .catalog
            .field(via.field)
            .ok_or(Refusal::UnknownField(via.field))?;
        let target = fk
            .target
            .and_then(|id| self.catalog.field(id))
            .ok_or(Refusal::NoForeignKeyTarget(via.field))?;
        let table = target
            .table_name
            .as_deref()
            .ok_or(Refusal::NoForeignKeyTarget(via.field))?;
        if target.table.is_none() || target.table != info.table {
            return Err(Refusal::Cannot("a column outside its foreign key's table"));
        }
        let from = match &via.join_alias {
            Some(alias) => self.explicit_join(alias, fk)?,
            None => self.on_base(fk)?,
        };
        Ok(ForeignKey {
            from: format!("{from}.{}", quote(&fk.name)?),
            from_name: fk.name.clone(),
            table: quote(table)?,
            table_name: table.to_owned(),
            key: quote(&target.name)?,
        })
    }

    /// The alias of the implicit join to the table `via` points at, which
    /// is added to the stage the first time it is needed.
    fn implicit_join(&mut self, via: &Via, info: &FieldInfo) -> Result<String, Refusal> {
        let key = self.foreign_key(via, info)?;
        let suffix = via
            .join_alias
            .as_deref()
            .map(|alias| format!(" ({alias})"))
            .unwrap_or_default();
        let alias = quote(&format!("{} via {}{suffix}", key.table_name, key.from_name))?;
        let join = ImplicitJoin {
            right: format!("{alias}.{}", key.key),
            left: key.from,
            table: key.table,
            alias: alias.clone(),
        };
        if !self.implicit.contains(&join) {
            self.implicit.push(join);
        }
        Ok(alias)
    }
}

/// What Metabase puts between a JSON column and the key it unfolds from it,
/// and again between keys of a deeper path.
pub(super) const JSON_KEY_ARROW: &str = " \u{2192} ";

/// The text at a path of keys inside a JSON column.
fn json_text(qualifier: &str, column: &str, path: &str) -> Result<String, Refusal> {
    let keys: Vec<String> = path
        .split(JSON_KEY_ARROW)
        .map(|key| format!("\"{}\"", key.replace('\\', "\\\\").replace('"', "\\\"")))
        .collect();
    let path = text(&format!("$.{}", keys.join(".")))?;
    Ok(format!(
        "JSON_UNQUOTE(JSON_EXTRACT({qualifier}.{}, {path}))",
        quote(column)?
    ))
}

/// A foreign key column and the table column it points at, quoted.
pub(super) struct ForeignKey {
    /// The key as the stage names it: `` `orders`.`customer_id` ``.
    pub(super) from: String,
    from_name: String,
    pub(super) table: String,
    table_name: String,
    /// The column the key points at, without its table.
    pub(super) key: String,
}
