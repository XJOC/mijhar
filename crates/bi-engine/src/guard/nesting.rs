//! How deep a statement may be. Parsing, walking and dropping one recurse, so a
//! deep enough statement ends the thread's stack, and the whole process with
//! it. `sqlparser` stops most brackets inside brackets at fifty and counts
//! nothing else: it reads `1 + 1 + 1` in a loop that puts all it has so far
//! one level down for each `+`. So the tokens are judged first, while there is
//! no tree, each at the most stack that any statement was measured to give it.

use sqlparser::keywords::Keyword;
use sqlparser::tokenizer::{Token, TokenWithSpan, Word};

use crate::EngineError;
use crate::source::SourceKind;

/// What a statement may take of the 2 MiB a worker has. The rest is for what
/// called the guard, and for the levels `sqlparser` counts outside brackets.
const MAX_STACK: usize = 1280 * 1024;

/// A bracket inside a bracket. A function call takes the most.
const BRACKET: usize = 26 * 1024;

/// What a query in a bracket takes besides. One in a `FROM` takes the most.
const QUERY: usize = 21 * 1024;

/// A join. One that comes before the `ON` of the last is read inside it.
const JOIN: usize = 7_000;

/// Any other keyword or operator.
const LINK: usize = 100;

/// A link on the left of a word that copies all that is on its left.
const COPIED_LINK: usize = 2_500;

pub(super) fn check(tokens: &[TokenWithSpan], kind: SourceKind) -> Result<(), EngineError> {
    if stack(tokens, kind) > MAX_STACK {
        return Err(EngineError::SqlTooLong);
    }
    Ok(())
}

/// The most stack a statement can take, whatever its tokens turn out to mean.
fn stack(tokens: &[TokenWithSpan], kind: SourceKind) -> usize {
    let (mut links, mut joins, mut copied, mut deepest) = (0, 0, 0, 0);
    // How many links came before the expression being read, and what all it
    // stands in takes. Then the same for what each open bracket stands in.
    let (mut before, mut depth) = (0, 0);
    let mut outer = Vec::new();
    for TokenWithSpan { token, .. } in tokens {
        match token {
            Token::LParen | Token::LBracket | Token::LBrace => {
                outer.push((before, depth));
                (before, depth) = (links, depth + BRACKET);
            }
            Token::RParen | Token::RBracket | Token::RBrace => {
                (before, depth) = outer.pop().unwrap_or((before, depth));
            }
            // No expression goes on past a comma.
            Token::Comma => before = links,
            Token::Word(word) => match word.keyword {
                // Queries that share a bracket are read one after the other.
                Keyword::SELECT => {
                    depth = QUERY + outer.last().map_or(0, |(_, depth)| depth + BRACKET);
                }
                Keyword::JOIN => joins += 1,
                _ if copies_its_left(word, kind) => copied = copied.max(links - before),
                _ => {}
            },
            _ => {}
        }
        deepest = deepest.max(depth);
        links += links_of(token);
    }
    deepest + joins * JOIN + links * LINK + copied * COPIED_LINK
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
