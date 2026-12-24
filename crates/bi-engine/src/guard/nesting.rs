//! How deep a statement may be. Parsing, walking and dropping one recurse, so a
//! deep enough statement ends the thread's stack, and the whole process with
//! it. `sqlparser` counts every level that stands inside another and stops at
//! the number it is given. It does not count a chain: it reads `1 + 1 + 1` in
//! a loop that puts all it has so far one level down for each `+`. So the
//! chains are weighed first, on the tokens, while there is no tree, and the
//! parser gets as many levels as fit in what they leave. Every weight is the
//! most that any statement was measured to take in a release build.

use sqlparser::keywords::Keyword;
use sqlparser::tokenizer::{Token, TokenWithSpan};

use crate::EngineError;
use crate::source::SourceKind;

/// What a statement may take of the 2 MiB a worker has. The rest is for what
/// called the guard, and for the first call of each kind.
const MAX_STACK: usize = 1824 * 1024;

/// A level that `sqlparser` counts. A bracket after `UNION` and `INTERSECT`
/// takes the most: both have a call open that it does not count.
const LEVEL: usize = 38 * 1024;

/// An ordinary report needs as many. With fewer the parser would call it wrong
/// and not too long, for it reads a `CASE` it has no level for as a column.
const MIN_LEVELS: usize = 10;

/// A bracket in a bracket, for the few it does not count, such as the columns
/// of a `JSON_TABLE`.
const BRACKET: usize = 2 * 1024;

/// A join. One that comes before the `ON` of the last is read inside it.
const JOIN: usize = 7_000;

/// Any other keyword or operator.
const LINK: usize = 100;

/// `sqlparser` copies all that stands on the left of these operators, and a
/// copy takes twenty-five times the stack of a walk. So each is read as one of
/// the same rank that it only moves. The tree is the same, and the guard judges
/// what stands on both sides and not the operator.
pub(super) fn avoid_copies(tokens: &mut [TokenWithSpan], kind: SourceKind) {
    let mut after_period = false;
    for TokenWithSpan { token, .. } in tokens {
        let is_name = std::mem::replace(&mut after_period, *token == Token::Period);
        let Token::Word(word) = token else { continue };
        match (kind, word.keyword) {
            // MySQL keeps this word for itself, but not in `t1.div`.
            (SourceKind::MySql, Keyword::DIV) if is_name => word.keyword = Keyword::NoKeyword,
            (SourceKind::MySql, Keyword::DIV) => *token = Token::Div,
            // SQLite has one rule for the four, and each may be a name too, so
            // the word keeps its text.
            (SourceKind::Sqlite, Keyword::GLOB | Keyword::MATCH | Keyword::REGEXP) => {
                word.keyword = Keyword::LIKE;
            }
            _ => {}
        }
    }
}

/// How many levels deep the parser may go into a statement.
pub(super) fn levels(tokens: &[TokenWithSpan]) -> Result<usize, EngineError> {
    let levels = MAX_STACK.saturating_sub(chains(tokens)) / LEVEL;
    if levels < MIN_LEVELS {
        return Err(EngineError::SqlTooLong);
    }
    Ok(levels)
}

/// The most stack a statement can take besides those levels, whatever its
/// tokens turn out to mean.
fn chains(tokens: &[TokenWithSpan]) -> usize {
    let (mut links, mut joins, mut open, mut deepest) = (0, 0, 0_usize, 0);
    for TokenWithSpan { token, .. } in tokens {
        links += links_of(token);
        match token {
            Token::Word(word) if word.keyword == Keyword::JOIN => joins += 1,
            Token::LParen | Token::LBracket | Token::LBrace => {
                open += 1;
                deepest = deepest.max(open);
            }
            Token::RParen | Token::RBracket | Token::RBrace => open = open.saturating_sub(1),
            _ => {}
        }
    }
    deepest * BRACKET + joins * JOIN + links * LINK
}

/// Every link takes an operator, a keyword or a bracket. Names, values and
/// commas make none: a list of ten thousand numbers is as flat as one of two.
fn links_of(token: &Token) -> usize {
    match token {
        Token::Word(word) => usize::from(word.keyword != Keyword::NoKeyword),
        // `sqlparser` writes the type of an array out when it refuses one, and
        // to write a level takes three times as much as to walk it.
        Token::LBracket => 3,
        Token::Whitespace(_)
        | Token::Comma
        | Token::Period
        | Token::RParen
        | Token::RBracket
        | Token::RBrace
        | Token::Number(..)
        | Token::SingleQuotedString(_)
        | Token::DoubleQuotedString(_)
        | Token::HexStringLiteral(_)
        | Token::Placeholder(_) => 0,
        _ => 1,
    }
}

#[cfg(test)]
#[path = "copies_tests.rs"]
mod copies_tests;
#[cfg(test)]
#[path = "nesting_tests.rs"]
mod tests;
