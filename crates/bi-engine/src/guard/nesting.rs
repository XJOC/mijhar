//! How deep a statement may be. Parsing, walking and dropping one recurse, so a
//! deep enough statement ends the thread's stack, and the whole process with
//! it. `sqlparser` counts every level that stands inside another and stops at
//! the number it is given. It does not count a chain: it reads `1 + 1 + 1` in
//! a loop that puts all it has so far one level down for each `+`. So the
//! chains are weighed first, on the tokens, while there is no tree, and the
//! parser gets as many levels as fit in what they leave. Every weight is the
//! most that any statement was measured to take in a release build.

use sqlparser::keywords::Keyword;
use sqlparser::tokenizer::{Token, TokenWithSpan, Word};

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

/// A link on the left of a word that copies all that is on its left.
const COPIED_LINK: usize = 2_500;

/// How many levels deep the parser may go into a statement.
pub(super) fn levels(tokens: &[TokenWithSpan], kind: SourceKind) -> Result<usize, EngineError> {
    let levels = MAX_STACK.saturating_sub(chains(tokens, kind)) / LEVEL;
    if levels < MIN_LEVELS {
        return Err(EngineError::SqlTooLong);
    }
    Ok(levels)
}

/// The most stack a statement can take besides those levels, whatever its
/// tokens turn out to mean.
fn chains(tokens: &[TokenWithSpan], kind: SourceKind) -> usize {
    let (mut links, mut joins, mut copied, mut deepest) = (0, 0, 0, 0);
    // How many links came before the item of a list that is being read, and
    // before the part of it that a copying word would take. Each open bracket
    // keeps the two for what comes after it.
    let (mut item, mut part) = (0, 0);
    let mut outer = Vec::new();
    // Where a value is due any keyword may be a name, so one ends an expression
    // only after a value. All of `INTERVAL a OR b DAY` is one value.
    let (mut after_value, mut interval) = (false, false);
    for TokenWithSpan { token, .. } in tokens {
        match token {
            Token::Whitespace(_) => continue,
            Token::LParen | Token::LBracket | Token::LBrace => {
                outer.push((item, part));
                (item, part) = (links, links);
                deepest = deepest.max(outer.len());
            }
            Token::RParen | Token::RBracket | Token::RBrace => {
                (item, part) = outer.pop().unwrap_or((item, part));
            }
            Token::Comma => (item, part) = (links, links),
            Token::Word(word) => match word.keyword {
                Keyword::JOIN => joins += 1,
                Keyword::INTERVAL => interval = true,
                // All of a `CASE` is one value again.
                Keyword::END => part = item,
                Keyword::FROM | Keyword::UNION if after_value => (item, part) = (links, links),
                Keyword::WHEN | Keyword::THEN | Keyword::ELSE if after_value => part = links,
                Keyword::OR if after_value && !interval => part = links,
                _ if copies_its_left(word, kind) => copied = copied.max(links - part),
                _ => {}
            },
            _ => {}
        }
        after_value = ends_a_value(token);
        links += links_of(token);
    }
    deepest * BRACKET + joins * JOIN + links * LINK + copied * COPIED_LINK
}

/// The operators `sqlparser` reads in its dialects, which only borrow the
/// expression so far.
fn copies_its_left(word: &Word, kind: SourceKind) -> bool {
    match kind {
        SourceKind::MySql => word.keyword == Keyword::DIV,
        SourceKind::Postgres => false,
        SourceKind::Sqlite => matches!(
            word.keyword,
            Keyword::GLOB | Keyword::MATCH | Keyword::REGEXP
        ),
    }
}

fn ends_a_value(token: &Token) -> bool {
    match token {
        Token::Word(word) => matches!(word.keyword, Keyword::NoKeyword | Keyword::END),
        Token::Comma | Token::Period => false,
        _ => links_of(token) == 0,
    }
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
#[path = "nesting_tests.rs"]
mod tests;
