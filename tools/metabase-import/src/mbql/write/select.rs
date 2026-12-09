//! The columns a stage returns, with the names Metabase gives them.

use std::collections::HashSet;

use super::coltype::ColType;
use super::ident::quote;
use super::scope::{Base, OutCol, Scope};
use crate::mbql::ast::{Expr, FieldTarget, JoinFields, Stage};
use crate::mbql::refusal::Refusal;

/// A column ready for the `SELECT` list.
pub(super) struct Column {
    pub(super) sql: String,
    pub(super) out: OutCol,
}

impl Column {
    pub(super) fn line(&self) -> Result<String, Refusal> {
        Ok(format!("{} AS {}", self.sql, quote(&self.out.name)?))
    }
}

/// The columns of a stage that neither groups nor summarises.
pub(super) fn rows(scope: &mut Scope<'_>, stage: &Stage) -> Result<Vec<Column>, Refusal> {
    // The order is Metabase's `returned-columns-method ::stage`: with
    // `fields`, those in their order and then what each join adds that they
    // do not already list; without, the source's columns, the expressions,
    // then what each join adds.
    let mut columns = Vec::new();
    match &stage.fields {
        Some(fields) => {
            for field in fields {
                columns.push(named(scope, field)?);
            }
            for index in 0..scope.joins.len() {
                let alias = scope.joins[index].alias.clone();
                let listed: HashSet<String> = fields
                    .iter()
                    .zip(&columns)
                    .filter(|(f, _)| matches!(f, Expr::Field(f) if f.join_alias.as_deref() == Some(alias.as_str())))
                    .map(|(_, c)| c.out.name.clone())
                    .collect();
                let added = join_columns(scope, index)?;
                columns.extend(added.into_iter().filter(|c| !listed.contains(&c.out.name)));
            }
        }
        None => {
            columns = inherited(scope)?;
            for expression in stage.expressions.iter() {
                columns.push(named(scope, &Expr::Expression(expression.name.clone()))?);
            }
            for index in 0..scope.joins.len() {
                columns.extend(join_columns(scope, index)?);
            }
        }
    }
    unique(&mut columns);
    Ok(columns)
}

/// What one join adds to the rows: every column of its table the export
/// lists (the export leaves out the sensitive and retired ones), or the
/// ones the join lists, each named `<join>__<column>` as Metabase names it.
fn join_columns(scope: &mut Scope<'_>, index: usize) -> Result<Vec<Column>, Refusal> {
    let join = &scope.joins[index];
    match &join.fields {
        JoinFields::None => Ok(Vec::new()),
        JoinFields::List(fields) => fields
            .iter()
            .map(|f| named(scope, &Expr::Field(f.clone())))
            .collect(),
        JoinFields::All | JoinFields::Unset => {
            let alias = quote(&join.alias)?;
            let table = scope.catalog.columns_of(join.table);
            if table.is_empty() {
                return Err(Refusal::Cannot(
                    "a join's columns, as the export does not list its table's",
                ));
            }
            table
                .into_iter()
                .map(|info| {
                    Ok(Column {
                        sql: format!("{alias}.{}", quote(&info.name)?),
                        out: OutCol {
                            name: format!("{}__{}", join.alias, info.name),
                            ty: info
                                .base_type
                                .as_deref()
                                .map_or(ColType::Other, ColType::of),
                        },
                    })
                })
                .collect()
        }
    }
}

/// All the columns of a source whose columns are known.
fn inherited(scope: &mut Scope<'_>) -> Result<Vec<Column>, Refusal> {
    let Base::Inline {
        alias,
        columns: Some(known),
        ..
    } = &scope.base
    else {
        return Err(Refusal::Cannot(
            "rows without a fields list, as the table's columns are not in the export",
        ));
    };
    let alias = quote(alias)?;
    known
        .iter()
        .map(|c| {
            Ok(Column {
                sql: format!("{alias}.{}", quote(&c.name)?),
                out: c.clone(),
            })
        })
        .collect()
}

/// A column of the result named as Metabase names it: a column by its own
/// name, an expression by the name it was given.
pub(super) fn named(scope: &mut Scope<'_>, expr: &Expr) -> Result<Column, Refusal> {
    let name = match expr {
        Expr::Expression(name) => name.clone(),
        Expr::Field(field) => match &field.target {
            FieldTarget::Name(name) => name.clone(),
            FieldTarget::Id(id) => {
                let info = scope.catalog.field(*id).ok_or(Refusal::UnknownField(*id))?;
                // Metabase names a column of an explicit join after the
                // join, so a question built on this one finds it by that name.
                match &field.join_alias {
                    Some(alias) => format!("{alias}__{}", info.name),
                    None => info.name.clone(),
                }
            }
        },
        _ => {
            return Err(Refusal::Cannot(
                "a calculation that is not a named expression",
            ));
        }
    };
    let sql = scope.expr(expr)?;
    Ok(Column {
        sql: sql.text,
        out: OutCol { name, ty: sql.ty },
    })
}

/// A second column with a name already taken becomes `name_2`, then
/// `name_3`, as Metabase names them.
pub(super) fn unique(columns: &mut [Column]) {
    let mut taken: HashSet<String> = HashSet::new();
    for column in columns.iter_mut() {
        let base = column.out.name.clone();
        let mut candidate = base.clone();
        let mut n = 2;
        while !taken.insert(candidate.clone()) {
            candidate = format!("{base}_{n}");
            n += 1;
        }
        column.out.name = candidate;
    }
}
