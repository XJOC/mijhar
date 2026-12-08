//! What a card's definition is: a builder question to translate, or a SQL
//! question to use as it is.

use super::ast::Query;
use super::read;
use super::refusal::Refusal;
use crate::export::{Card, Stage};

pub(super) enum Definition<'a> {
    Builder(Query),
    Sql(&'a str),
}

const NATIVE_STAGE: &str = "mbql.stage/native";

pub(super) fn of(card: &Card) -> Result<Definition<'_>, Refusal> {
    let query = card
        .dataset_query
        .as_ref()
        .ok_or(Refusal::Cannot("a question without a definition"))?;
    if query.kind.as_deref() == Some("query") {
        return Err(Refusal::LegacyQuery);
    }
    if let Some(native) = &query.native {
        // The older shape of a SQL question; it holds no builder stages.
        return sql(native.query.as_deref(), !native.tags.is_empty());
    }
    let is_native = |stage: &Stage| stage.kind.as_deref() == Some(NATIVE_STAGE);
    match query.stages.as_slice() {
        [] => Err(Refusal::Cannot("a question without stages")),
        [only] if is_native(only) => sql(only.native.as_deref(), !only.tags.is_empty()),
        stages if stages.iter().any(is_native) => {
            Err(Refusal::Cannot("a SQL stage among builder stages"))
        }
        stages => read::query(stages.iter().map(|stage| &stage.mbql)).map(Definition::Builder),
    }
}

/// A SQL question can be a subquery only when it has no variables: the
/// dashboard fills those in, and a subquery would hide them from it.
fn sql(text: Option<&str>, has_tags: bool) -> Result<Definition<'_>, Refusal> {
    let text = text.ok_or(Refusal::Cannot("a SQL question without SQL"))?;
    if has_tags || text.contains("{{") || text.contains("[[") {
        return Err(Refusal::Cannot("a SQL question with variables as a source"));
    }
    Ok(Definition::Sql(text))
}
