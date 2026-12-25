//! The part of the template that reads SQL the way the server does: where a
//! string, a quoted name or a comment ends. The engines differ on escapes,
//! quotes and nesting, and the guard walks a query with the same functions,
//! so both cut it where the server will.

use crate::source::SourceKind;

/// The index just past the string or quoted name that starts at `i`, or
/// `None` when `i` starts none. The guard walks a query with this and
/// `comment_end` too, so both must cut it where the server does.
pub(crate) fn quoted_end(sql: &str, i: usize, kind: SourceKind) -> Option<usize> {
    let bytes = sql.as_bytes();
    match bytes.get(i).copied()? {
        b'\'' | b'"' => Some(skip_quoted(bytes, i, backslash_escapes(bytes, i, kind))),
        b'`' if kind != SourceKind::Postgres => Some(skip_quoted(bytes, i, false)),
        b'$' if kind == SourceKind::Postgres => dollar_quote_end(bytes, i),
        _ => None,
    }
}

/// `quoted_end` for the comment that starts at `i`.
pub(crate) fn comment_end(sql: &str, i: usize, kind: SourceKind) -> Option<usize> {
    let bytes = sql.as_bytes();
    match (bytes.get(i).copied()?, bytes.get(i + 1).copied()) {
        (b'#', _) if kind == SourceKind::MySql => Some(skip_line(bytes, i, false)),
        (b'-', Some(b'-')) if kind != SourceKind::MySql || is_dash_comment(bytes, i) => {
            Some(skip_line(bytes, i, kind == SourceKind::Postgres))
        }
        (b'/', Some(b'*')) => Some(skip_block_comment(bytes, i, kind == SourceKind::Postgres)),
        _ => None,
    }
}

/// True when a backslash escapes inside the quote that starts at `start`:
/// MySQL's string literals, and PostgreSQL's `E'...'` strings only. SQLite's
/// strings end at their quote and nothing else.
fn backslash_escapes(bytes: &[u8], start: usize, kind: SourceKind) -> bool {
    match (bytes.get(start).copied(), kind) {
        (Some(b'`'), _) | (_, SourceKind::Sqlite) => false,
        (_, SourceKind::MySql) => true,
        (Some(b'\''), SourceKind::Postgres) => {
            let prefix = start.checked_sub(1).and_then(|i| bytes.get(i));
            let before = start.checked_sub(2).and_then(|i| bytes.get(i));
            matches!(prefix, Some(b'e' | b'E')) && !before.is_some_and(|&b| is_identifier_byte(b))
        }
        (_, SourceKind::Postgres) => false,
    }
}

/// What a name or a number goes on with, for every engine.
pub(crate) fn is_identifier_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'$') || byte >= 0x80
}

/// Index just past the closing quote. `''` doubles a quote everywhere;
/// `backslash` says whether a backslash escapes the next byte.
fn skip_quoted(bytes: &[u8], start: usize, backslash: bool) -> usize {
    let quote = bytes.get(start).copied();
    let mut i = start + 1;
    while let Some(&byte) = bytes.get(i) {
        if byte == b'\\' && backslash {
            i += 2;
        } else if Some(byte) == quote {
            if bytes.get(i + 1).copied() == quote {
                i += 2;
            } else {
                return i + 1;
            }
        } else {
            i += 1;
        }
    }
    bytes.len()
}

/// MySQL only treats `--` as a comment when whitespace or a control character
/// follows, so `5--1` stays arithmetic and its variables are still replaced.
/// PostgreSQL and SQLite always read it as one.
fn is_dash_comment(bytes: &[u8], i: usize) -> bool {
    bytes.get(i + 2).is_none_or(|&c| c <= b' ')
}

/// A line comment ends at the line feed; PostgreSQL ends it at a carriage
/// return too.
fn skip_line(bytes: &[u8], start: usize, postgres: bool) -> usize {
    bytes
        .iter()
        .skip(start)
        .position(|&c| c == b'\n' || (postgres && c == b'\r'))
        .map_or(bytes.len(), |n| start + n + 1)
}

/// PostgreSQL block comments nest; MySQL's end at the first `*/`.
fn skip_block_comment(bytes: &[u8], start: usize, nested: bool) -> usize {
    let mut depth = 1;
    let mut i = start + 2;
    while let Some(pair) = bytes.get(i..i + 2) {
        match pair {
            b"*/" => {
                depth -= 1;
                i += 2;
                if depth == 0 || !nested {
                    return i;
                }
            }
            b"/*" if nested => {
                depth += 1;
                i += 2;
            }
            _ => i += 1,
        }
    }
    bytes.len()
}

/// Index just past a PostgreSQL dollar-quoted string (`$$...$$` or
/// `$tag$...$tag$`) that starts at `start`, or `None` when the `$` starts
/// something else: a `$1` marker, or the middle of an identifier.
fn dollar_quote_end(bytes: &[u8], start: usize) -> Option<usize> {
    if start
        .checked_sub(1)
        .and_then(|i| bytes.get(i))
        .is_some_and(|&b| is_identifier_byte(b))
    {
        return None;
    }
    let tag_len = bytes
        .iter()
        .skip(start + 1)
        .enumerate()
        .take_while(|&(n, &b)| {
            b == b'_' || b >= 0x80 || b.is_ascii_alphabetic() || (n > 0 && b.is_ascii_digit())
        })
        .count();
    let open_end = start + 1 + tag_len;
    if bytes.get(open_end) != Some(&b'$') {
        return None;
    }
    let tag = bytes.get(start..=open_end)?;
    let body = bytes.get(open_end + 1..)?;
    let end = body
        .windows(tag.len())
        .position(|w| w == tag)
        .map_or(bytes.len(), |n| open_end + 1 + n + tag.len());
    Some(end)
}
