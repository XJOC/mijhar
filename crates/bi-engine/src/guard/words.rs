//! What a word is. A database keeps some words for one use each. `sqlparser`
//! takes nearly any word for whatever fits in its place, `FROM` for a column
//! too, and then judges another query than the one that runs. So before it
//! starts, every word is settled here the way the database will read it.

use sqlparser::ast::Ident;
use sqlparser::keywords::Keyword;
use sqlparser::tokenizer::{Token, TokenWithSpan};

use crate::source::SourceKind;

/// These give a query its shape, and none is a name unless it is in quotes or
/// comes right after a period. Only MySQL knows `STRAIGHT_JOIN`, and the others
/// lose no name that anyone gives.
const SHAPE: [Keyword; 15] = [
    Keyword::AS,
    Keyword::FROM,
    Keyword::GROUP,
    Keyword::HAVING,
    Keyword::INTO,
    Keyword::JOIN,
    Keyword::LIMIT,
    Keyword::ON,
    Keyword::ORDER,
    Keyword::SELECT,
    Keyword::STRAIGHT_JOIN,
    Keyword::TABLE,
    Keyword::UNION,
    Keyword::USING,
    Keyword::WHERE,
];

pub(super) fn settle(tokens: &mut [TokenWithSpan], kind: SourceKind) {
    let (mut after_period, mut after_as) = (false, false);
    for TokenWithSpan { token, .. } in tokens {
        match token {
            Token::Whitespace(_) => continue,
            Token::Word(word) if after_period || after_as && SHAPE.contains(&word.keyword) => {
                word.keyword = Keyword::NoKeyword;
            }
            _ => settle_word(token, kind),
        }
        after_period = *token == Token::Period;
        // PostgreSQL takes any word there for the name of a column.
        after_as = kind == SourceKind::Postgres
            && matches!(token, Token::Word(word) if word.keyword == Keyword::AS);
    }
}

fn settle_word(token: &mut Token, kind: SourceKind) {
    let Token::Word(word) = token else { return };
    match (kind, word.keyword) {
        // `sqlparser` copies all that stands on the left of these operators,
        // and a copy takes twenty-five times the stack of a walk. So each is
        // read as one of the same rank that it only moves. The tree is the
        // same, and the guard judges both sides and not the operator.
        (SourceKind::MySql, Keyword::DIV) => *token = Token::Div,
        // SQLite has one rule for the four, and each may be a name too, so the
        // word keeps its text.
        (SourceKind::Sqlite, Keyword::GLOB | Keyword::MATCH | Keyword::REGEXP) => {
            word.keyword = Keyword::LIKE;
        }
        // The parser goes by the keyword, so a word loses its text without
        // harm, and a name that has none was never one.
        (_, keyword) if SHAPE.contains(&keyword) => word.value.clear(),
        _ => {}
    }
}

/// Whether the parser took a word that gives the query its shape for a name.
pub(super) fn is_misread(name: &Ident) -> bool {
    name.value.is_empty() && name.quote_style.is_none()
}

#[cfg(test)]
#[path = "words_tests.rs"]
mod tests;
