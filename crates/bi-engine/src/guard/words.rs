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
/// lose no name that anyone gives. `FOR` starts a lock.
const SHAPE: [Keyword; 16] = [
    Keyword::AS,
    Keyword::FOR,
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

/// As a type, `INTERVAL` may name one of these.
const UNITS: [Keyword; 6] = [
    Keyword::YEAR,
    Keyword::MONTH,
    Keyword::DAY,
    Keyword::HOUR,
    Keyword::MINUTE,
    Keyword::SECOND,
];

pub(super) fn settle(tokens: &mut [TokenWithSpan], kind: SourceKind) {
    let (mut before, mut had_case) = (&mut Token::EOF, false);
    for TokenWithSpan { token, .. } in tokens {
        match token {
            Token::Whitespace(_) => continue,
            Token::Word(word) if is_name(word.keyword, before, had_case, kind) => {
                word.keyword = Keyword::NoKeyword;
            }
            _ => settle_word(token, kind),
        }
        if let Token::Word(word) = token {
            had_case |= word.keyword == Keyword::CASE;
            // PostgreSQL knows an interval by the text that follows, and the
            // parser takes any word for that text.
            if let Token::Word(interval) = before
                && interval.keyword == Keyword::INTERVAL
                && kind == SourceKind::Postgres
                && !UNITS.contains(&word.keyword)
            {
                interval.keyword = Keyword::NoKeyword;
            }
        }
        before = token;
    }
}

/// Whether a word is a name because of what comes before it.
fn is_name(word: Keyword, before: &Token, had_case: bool, kind: SourceKind) -> bool {
    match before {
        Token::Period => true,
        // PostgreSQL takes any word there for the name of a column.
        Token::Word(before) if before.keyword == Keyword::AS && kind == SourceKind::Postgres => {
            SHAPE.contains(&word)
        }
        // With no `CASE` to close it is a name, and needs no `AS`.
        _ => word == Keyword::END && !had_case,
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
        // No words of their own there, so a column may have them for a name.
        (SourceKind::Sqlite, Keyword::FOR | Keyword::INTERVAL) => {
            word.keyword = Keyword::NoKeyword;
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
