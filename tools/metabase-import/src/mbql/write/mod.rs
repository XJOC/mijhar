//! Writes the SQL of a read question: one `SELECT` per stage, each stage
//! reading the one before as a subquery.

mod bucket;
mod civil;
mod coltype;
mod cond;
mod expr;
mod ident;
mod interval;
mod scope;
mod select;
mod stage;
mod summary;
#[cfg(test)]
mod testing;

use self::scope::Base;
pub(crate) use self::scope::OutCol;
use super::ast::{Query, Source};
use super::catalog::Catalog;
use super::refusal::Refusal;

/// What a translation needs besides the question itself.
pub(crate) struct Context<'a> {
    pub(crate) catalog: &'a Catalog,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Translated {
    pub(crate) sql: String,
    /// `None` when the result's columns are not known, as for a source that
    /// is a SQL question.
    pub(crate) columns: Option<Vec<OutCol>>,
}

pub(crate) fn translate(ctx: &Context<'_>, query: &Query) -> Result<Translated, Refusal> {
    let mut previous: Option<Translated> = None;
    for (index, stage) in query.stages.iter().enumerate() {
        let base = match (&stage.source, previous.take()) {
            (Source::Table(id), None) => Base::Table {
                id: *id,
                name: ctx
                    .catalog
                    .table(*id)
                    .ok_or(Refusal::UnknownTable(*id))?
                    .to_owned(),
            },
            (Source::Previous, Some(before)) => Base::Inline {
                sql: before.sql,
                alias: format!("stage {index}"),
                columns: before.columns,
            },
            (Source::Card(_), None) => return Err(Refusal::Cannot("a question as the source")),
            _ => return Err(Refusal::shape("stage", "a source that fits its place")),
        };
        previous = Some(stage::build(ctx.catalog, stage, base)?);
    }
    previous.ok_or_else(|| Refusal::shape("stages", "at least one stage"))
}
