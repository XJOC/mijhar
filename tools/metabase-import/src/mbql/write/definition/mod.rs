//! The builder definition of a question, written from what the translator
//! already read and rendered: the same stage, the same scope, the same names
//! for the result columns. A definition is given only when the whole question
//! fits; the first thing that does not is the reason, and the card keeps the
//! translator's SQL either way.

mod columns;
mod conditions;
mod results;
mod walk;

#[cfg(test)]
mod cases_tests;
// The live test on a real server reads the same cases.
#[cfg(test)]
pub(super) mod cases_fixtures;
#[cfg(test)]
mod condition_tests;
#[cfg(test)]
mod tests;

use std::collections::HashMap;
use std::ops::Range;

use bi_store::builder::{BuilderDef, Computed, Join, Rule};

use super::scope::{Base, Scope};
use crate::classify::CardVariable;
use crate::mbql::ast::Stage;
use crate::mbql::params::Param;
use crate::mbql::refusal::Refusal;

/// Why a question has no builder definition.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub(crate) enum Unfit {
    /// A part of the question the builder cannot write.
    #[error("{0}")]
    Shape(&'static str),
    /// The translator refused a part the second time it was looked at.
    #[error("{0}")]
    Refused(Refusal),
    /// The definition came out, and the store's check refuses it.
    #[error("the store's check refuses it: {0}")]
    Invalid(Rule),
}

impl From<Refusal> for Unfit {
    fn from(refusal: Refusal) -> Self {
        Unfit::Refused(refusal)
    }
}

/// What the translator hands over once the SQL of a stage is written.
pub(super) struct Parts<'a> {
    pub(super) stage: &'a Stage,
    /// The names of the result columns, as the translator gave them.
    pub(super) names: Vec<String>,
    /// Each dashboard filter mapped to the stage, with the places of its
    /// variables in `variables`.
    pub(super) params: &'a [(&'a Param, Range<usize>)],
    pub(super) variables: &'a [CardVariable],
}

/// The question being written: the tables it reads and the calculations its
/// columns use, which grow as columns are named.
struct Draft<'s, 'a> {
    scope: &'s mut Scope<'a>,
    parts: &'s Parts<'s>,
    base: String,
    /// The table each join alias of the stage stands for.
    aliases: HashMap<String, String>,
    joins: Vec<Join>,
    computed: Vec<Computed>,
}

pub(super) fn of(scope: &mut Scope<'_>, parts: &Parts<'_>) -> Result<BuilderDef, Unfit> {
    let base = match &scope.base {
        Base::Table { name, alias, .. } if name == alias => name.clone(),
        Base::Table { .. } => return Err(Unfit::Shape("a base table that a join alias hides")),
        Base::Inline { .. } => {
            return Err(Unfit::Shape("a question built on another question"));
        }
    };
    let mut draft = Draft {
        scope,
        parts,
        base,
        aliases: HashMap::new(),
        joins: Vec::new(),
        computed: Vec::new(),
    };
    draft.explicit_joins()?;
    let conditions = draft.conditions()?;
    let summarised = !parts.stage.aggregations.is_empty() || !parts.stage.breakouts.is_empty();
    let breakdowns = draft.breakdowns()?;
    let measures = draft.measures()?;
    let columns = if summarised {
        Vec::new()
    } else {
        draft.row_columns()?
    };
    let sort = draft.sort(summarised, &breakdowns, &measures)?;
    let limit = match parts.stage.limit {
        None => None,
        Some(rows) => Some(
            u32::try_from(rows)
                .map_err(|_| Unfit::Shape("a row limit past what the builder holds"))?,
        ),
    };
    let computed = draft.ordered_computed();
    let def = BuilderDef {
        version: 1,
        source: None,
        any_of: None,
        bin_width: None,
        running: false,
        table: draft.base.clone(),
        joins: draft.joins,
        computed,
        conditions,
        measures,
        breakdowns,
        columns,
        sort,
        limit,
    };
    bi_store::builder::validate(&def).map_err(|issue| Unfit::Invalid(issue.rule))?;
    Ok(def)
}
