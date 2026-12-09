//! Translates a Metabase question built in the query builder (MBQL 5
//! stages) into one SQL text for MySQL and MariaDB, so it moves like any
//! SQL card. The rules are in PROJECT_PLAN.md (the question translator).
//!
//! It refuses instead of guessing: a clause the rules do not list, or a
//! shape it does not know, is a `Refusal` that names it.

mod ast;
mod catalog;
mod params;
mod read;
mod refusal;
mod source;
mod write;

use std::collections::HashMap;

pub(crate) use self::catalog::{Catalog, FieldInfo, TableInfo};
pub(crate) use self::params::{Param, ParamKind};
pub(crate) use self::refusal::Refusal;
pub(crate) use self::write::{Translated, Unfit};
use crate::export::Card;

/// What a translation needs besides the question: the columns and tables
/// of the export, and the other questions a question may be built on.
pub(crate) struct Context<'a> {
    pub(crate) catalog: &'a Catalog,
    cards: HashMap<i64, &'a Card>,
}

impl<'a> Context<'a> {
    pub(crate) fn new(catalog: &'a Catalog, cards: &'a [Card]) -> Self {
        Context {
            catalog,
            cards: cards.iter().map(|card| (card.id, card)).collect(),
        }
    }
}

impl Context<'_> {
    pub(super) fn card(&self, id: i64) -> Option<&Card> {
        self.cards.get(&id).copied()
    }
}

/// The SQL of a question built in the query builder, with the dashboard
/// filters mapped to it as optional blocks.
pub(crate) fn translate(
    ctx: &Context<'_>,
    card: &Card,
    params: &[Param],
) -> Result<Translated, Refusal> {
    write::translate_card(ctx, card, 1, params)
}
