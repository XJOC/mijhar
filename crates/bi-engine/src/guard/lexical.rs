//! What is judged on the text itself, before the parser: the places where a
//! server and `sqlparser` read one query two ways, and the server's own
//! variables, which the parser does not tell from columns. The query is cut
//! with the template's lexer, which follows the server on where a string, a
//! quoted name or a comment ends.

use crate::EngineError;
use crate::mysql;
use crate::source::SourceKind;
use crate::template::{comment_end, quoted_end};

pub(super) fn check(sql: &str, kind: SourceKind) -> Result<(), EngineError> {
    if kind == SourceKind::Sqlite {
        return check_sqlite(sql);
    }
    let postgres = kind == SourceKind::Postgres;
    let mut i = 0;
    while let Some(rest) = sql.get(i..).filter(|rest| !rest.is_empty()) {
        if let Some(end) = quoted_end(sql, i, kind) {
            if postgres {
                check_dollar_tag(sql.get(i..end).unwrap_or_default())?;
            }
            i = end;
        } else if let Some(end) = comment_end(sql, i, kind) {
            if !postgres {
                check_comment(sql.get(i..end).unwrap_or_default())?;
            }
            i = end;
        } else {
            if postgres {
                check_postgres_code(rest)?;
            } else {
                check_mysql_code(rest)?;
            }
            i += rest.chars().next().map_or(1, char::len_utf8);
        }
    }
    Ok(())
}

/// SQLite reads a query up to its first NUL byte and `sqlparser` reads past it,
/// so the text after one is a query the guard saw and SQLite never runs, or the
/// other way round. No report writes a NUL, so none is let in. Nothing else
/// here: SQLite has no executable comment, and `--` and `/* */` end where the
/// parser ends them.
fn check_sqlite(sql: &str) -> Result<(), EngineError> {
    if sql.contains('\0') {
        Err(EngineError::SqlUnsupported)
    } else {
        Ok(())
    }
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

/// PostgreSQL takes any byte above ASCII in a `$tag$`; `sqlparser` takes
/// letters and digits, and would read the string's end somewhere else.
fn check_dollar_tag(quoted: &str) -> Result<(), EngineError> {
    let tag = quoted
        .strip_prefix('$')
        .and_then(|rest| rest.split('$').next());
    let readable = |tag: &str| tag.chars().all(|c| c.is_alphanumeric() || c == '_');
    if tag.is_some_and(|tag| !readable(tag)) {
        Err(EngineError::SqlUnsupported)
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

fn check_mysql_code(rest: &str) -> Result<(), EngineError> {
    // `sqlparser` reads a comment after `--` and a no-break or other wide
    // space; MySQL reads two minus signs and a name that starts with it.
    let after_dashes = rest.strip_prefix("--").and_then(|r| r.chars().next());
    if after_dashes.is_some_and(|c| !c.is_ascii() && c.is_whitespace()) {
        return Err(EngineError::SqlUnsupported);
    }
    match rest.strip_prefix("@@") {
        Some(variable) => check_variable(variable),
        None => Ok(()),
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
    let in_word = |c: char| c.is_ascii_alphanumeric() || c == '_' || c == '$';
    let end = text.find(|c| !in_word(c)).unwrap_or(text.len());
    text.split_at(end)
}
