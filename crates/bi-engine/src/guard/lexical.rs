//! What is judged on the text itself, before the parser: the places where a
//! server and `sqlparser` read one query two ways, and the server's own
//! variables, which the parser does not tell from columns. The query is cut
//! with the template's lexer, which follows the server on where a string, a
//! quoted name or a comment ends.

use sqlparser::tokenizer::{Token, TokenWithSpan, Whitespace};

use crate::EngineError;
use crate::mysql;
use crate::source::SourceKind;
use crate::template::{comment_end, is_identifier_byte, quoted_end};

pub(super) fn check(sql: &str, kind: SourceKind) -> Result<(), EngineError> {
    // SQLite reads a query up to its first NUL byte and `sqlparser` reads past
    // it, so one of them would see a text that the other does not.
    if sql.contains('\0') {
        return Err(EngineError::SqlUnsupported);
    }
    let check_code: fn(&str) -> Result<(), EngineError> = match kind {
        SourceKind::MySql => check_mysql_code,
        SourceKind::Postgres => check_postgres_code,
        SourceKind::Sqlite => check_sqlite_code,
    };
    let mut i = 0;
    while let Some(rest) = sql.get(i..).filter(|rest| !rest.is_empty()) {
        i = if let Some(end) = cut_end(sql, i, kind) {
            if kind == SourceKind::MySql {
                check_comment(sql.get(i..end).unwrap_or_default())?;
            }
            end
        } else {
            check_code(rest)?;
            // A word is one step, or a long one would be read again for each `$`
            // in it. What a server starts inside of one, `check_cuts` refuses. The
            // second sign of `@@` starts nothing.
            let signs = if rest.starts_with("@@") { 2 } else { 1 };
            i + split_word(rest).0.len().max(signs)
        };
    }
    Ok(())
}

/// `sqlparser` cuts the text once more, by rules of its own: it takes `>--` for
/// an operator and `1.FROM` for a name, and then judges a query that the server
/// does not run. So a text that the two cut in different places is refused.
pub(super) fn check_cuts(
    sql: &str,
    tokens: &[TokenWithSpan],
    kind: SourceKind,
) -> Result<(), EngineError> {
    let mut line_and_column = (1, 1);
    let mut places = sql.char_indices().map(|(at, c)| {
        line_and_column = match (c, line_and_column) {
            ('\n', (line, _)) => (line + 1, 1),
            (_, (line, column)) => (line, column + 1),
        };
        (line_and_column, at + c.len_utf8())
    });
    let mut start = 0;
    for TokenWithSpan { token, span } in tokens {
        let end = places.find(|(place, _)| *place == (span.end.line, span.end.column));
        match end {
            Some((_, end)) if is_cut_alike(sql, start, end, token, kind) => start = end,
            _ => return Err(EngineError::SqlUnsupported),
        }
    }
    Ok(())
}

/// Whether the server too takes what lies from `start` to `end` for one text,
/// quoted name or comment if it is one, and for one word if it is not.
fn is_cut_alike(sql: &str, start: usize, end: usize, token: &Token, kind: SourceKind) -> bool {
    let quoted = (start..end).find_map(|at| Some((at, cut_end(sql, at, kind)?)));
    match token {
        // The line feed is a part of the comment to one of them.
        Token::Whitespace(Whitespace::SingleLineComment { .. }) => {
            quoted == Some((start, end)) || quoted == Some((start, end + 1))
        }
        Token::Whitespace(Whitespace::MultiLineComment(_)) | Token::DollarQuotedString(_) => {
            quoted == Some((start, end))
        }
        _ => match quoted {
            Some((_, quoted_end)) => quoted_end == end,
            None => is_one_word(token, kind) && !splits_a_word(sql.as_bytes(), start),
        },
    }
}

fn is_one_word(token: &Token, kind: SourceKind) -> bool {
    match token {
        // `1.FROM` is a number and a word. A byte order mark starts a name to
        // `sqlparser` and is a space to SQLite.
        Token::Word(word) => {
            let name = word.value.trim_start_matches('@');
            name.bytes().all(is_identifier_byte) && !name.starts_with('\u{feff}')
        }
        // `$1FROM` is a marker and a word up to PostgreSQL 14.
        Token::Placeholder(marker) if kind == SourceKind::Postgres => {
            marker.bytes().skip(1).all(|b| b.is_ascii_digit())
        }
        _ => true,
    }
}

/// `0x1FROM` is one name to MySQL, and `0x1F` and `ROM` to `sqlparser`.
fn splits_a_word(bytes: &[u8], at: usize) -> bool {
    let is_in_word = |at| bytes.get(at).copied().is_some_and(is_identifier_byte);
    is_in_word(at) && at.checked_sub(1).is_some_and(is_in_word)
}

/// The index just past the text, the quoted name or the comment that the server
/// starts at `at`.
fn cut_end(sql: &str, at: usize, kind: SourceKind) -> Option<usize> {
    // No bracket is doubled in SQLite: `[a]]b]` is `[a]` and more. The template
    // keeps its own `[[` apart, so its lexer knows no such name.
    if kind == SourceKind::Sqlite && sql.as_bytes().get(at) == Some(&b'[') {
        let length = sql.get(at..)?.find(']');
        return Some(length.map_or(sql.len(), |length| at + length + 1));
    }
    quoted_end(sql, at, kind).or_else(|| comment_end(sql, at, kind))
}

/// MySQL runs the body of `/*! ... */` and MariaDB that of `/*M! ... */`,
/// each only for some server versions, so no reading of one is safe.
fn check_comment(comment: &str) -> Result<(), EngineError> {
    if comment.starts_with("/*!") || comment.starts_with("/*M!") {
        Err(EngineError::SqlExecutableComment)
    } else {
        Ok(())
    }
}

/// `U&"..."` is a name written with escapes, such as `set_config` as
/// `U&"set\005Fconfig"`. `sqlparser` reads `U & "..."` and another name.
fn check_postgres_code(rest: &str) -> Result<(), EngineError> {
    let escaped = rest
        .get(..3)
        .is_some_and(|start| start.eq_ignore_ascii_case("u&\""));
    if escaped {
        Err(EngineError::SqlUnsupported)
    } else {
        Ok(())
    }
}

/// `@@a` is a variable of the server, and `@a.` one of the session: its name
/// goes on over the period to MySQL. `sqlparser` ends it there, and what
/// follows a period is a name to it, `FROM` too.
fn check_mysql_code(rest: &str) -> Result<(), EngineError> {
    match rest.strip_prefix("@@") {
        Some(variable) => check_variable(variable),
        None => check_name(rest.strip_prefix('@'), '.'),
    }
}

/// `@a(')` is one variable to SQLite. `sqlparser` sees a text begin in it, and
/// would miss all that comes before the next quote.
fn check_sqlite_code(rest: &str) -> Result<(), EngineError> {
    check_name(rest.strip_prefix(['@', '$', ':', '#']), '(')
}

/// Refuses the name of a variable that goes on, for the server alone, with
/// `more`. Read from the text, since `sqlparser` takes `<@` for one operator
/// and sees no variable after it.
fn check_name(variable: Option<&str>, more: char) -> Result<(), EngineError> {
    match variable {
        Some(name) if split_word(name).1.starts_with(more) => Err(EngineError::SqlUnsupported),
        _ => Ok(()),
    }
}

/// `text` follows `@@`: a name, or a scope, a dot and a name. Read from the
/// text, since MySQL ends a word before `@@` where `sqlparser` does not.
fn check_variable(text: &str) -> Result<(), EngineError> {
    let (mut name, mut rest) = split_word(text);
    let scoped = ["global", "session", "local"]
        .iter()
        .any(|scope| scope.eq_ignore_ascii_case(name));
    if scoped {
        let after_dot = rest.trim_start().strip_prefix('.').unwrap_or_default();
        (name, rest) = split_word(after_dot.trim_start());
    }
    // A further part names a variable of a component or of a key cache.
    if rest.trim_start().starts_with('.') || !mysql::dialect::is_readable_variable(name) {
        Err(EngineError::SqlForbiddenFunction)
    } else {
        Ok(())
    }
}

fn split_word(text: &str) -> (&str, &str) {
    let end = text.bytes().position(|byte| !is_identifier_byte(byte));
    text.split_at(end.unwrap_or(text.len()))
}

#[cfg(test)]
#[path = "lexical_tests.rs"]
mod tests;
