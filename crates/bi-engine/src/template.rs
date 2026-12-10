//! Filter template: `{{name}}` becomes a bind marker and `[[ ... ]]` is an
//! optional block. A hand-written lexer skips strings, quoted identifiers and
//! comments so their contents are never treated as template syntax. A defined
//! variable inside quotes is an error instead: a bind marker cannot go there,
//! and leaving it as text would run the query with a silently wrong filter.

use std::fmt::Write as _;

use crate::EngineError;
use crate::source::SourceKind;

/// Matches the UI's list filter limit; also caps the bind count per variable.
const MAX_LIST_VALUES: usize = 100;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VarKind {
    Text,
    Number,
    Date,
}

/// One filter variable with the raw values the user sent. Empty strings count
/// as "no value", which is what an untouched filter input sends.
#[derive(Debug)]
pub struct Variable<'a> {
    pub name: &'a str,
    pub kind: VarKind,
    pub multiple: bool,
    pub values: &'a [String],
}

#[derive(Debug, Clone, PartialEq)]
pub enum BindValue {
    Text(String),
    Int(i64),
    Float(f64),
    /// Validated `YYYY-MM-DD`. MySQL compares the text with `DATE` columns
    /// directly; PostgreSQL binds it as a date.
    Date(String),
}

#[derive(Debug, PartialEq)]
pub struct Rendered {
    pub sql: String,
    /// In the same order as the markers in `sql`.
    pub binds: Vec<BindValue>,
}

/// Where an open `[[` started in the output, so the block can be dropped.
struct Block {
    sql_len: usize,
    binds_len: usize,
    has_empty: bool,
}

/// `render_for` for MySQL, which is what the Metabase import reads.
pub fn render(sql: &str, vars: &[Variable<'_>]) -> Result<Rendered, EngineError> {
    render_for(sql, vars, SourceKind::MySql)
}

/// `kind` decides the bind marker and how the lexer reads quotes, escapes and
/// comments, which differ between the engines.
pub fn render_for(
    sql: &str,
    vars: &[Variable<'_>],
    kind: SourceKind,
) -> Result<Rendered, EngineError> {
    let postgres = kind == SourceKind::Postgres;
    let bytes = sql.as_bytes();
    let mut out = Rendered {
        sql: String::with_capacity(sql.len()),
        binds: Vec::new(),
    };
    let mut block: Option<Block> = None;
    // Every index used to slice `sql` sits on an ASCII byte or at the end, so
    // it is always a char boundary and the slicing cannot panic.
    let mut copied = 0;
    let mut i = 0;
    while let Some(&byte) = bytes.get(i) {
        let next = bytes.get(i + 1).copied();
        if let Some(end) = skip_literal(sql, i, vars, postgres)? {
            i = end;
            continue;
        }
        match (byte, next) {
            (b'[', Some(b'[')) => {
                out.sql.push_str(&sql[copied..i]);
                if block.is_some() {
                    return Err(EngineError::TemplateNestedBlock);
                }
                block = Some(Block {
                    sql_len: out.sql.len(),
                    binds_len: out.binds.len(),
                    has_empty: false,
                });
                i += 2;
                copied = i;
            }
            (b']', Some(b']')) if block.is_some() => {
                out.sql.push_str(&sql[copied..i]);
                if let Some(done) = block.take()
                    && done.has_empty
                {
                    out.sql.truncate(done.sql_len);
                    out.binds.truncate(done.binds_len);
                }
                i += 2;
                copied = i;
            }
            (b'{', Some(b'{')) => {
                out.sql.push_str(&sql[copied..i]);
                i = replace_variable(sql, i, vars, block.as_mut(), &mut out, kind)?;
                copied = i;
            }
            _ => i += 1,
        }
    }
    if block.is_some() {
        return Err(EngineError::TemplateUnclosedBlock);
    }
    out.sql.push_str(&sql[copied..]);
    Ok(out)
}

/// The index just past the string, quoted name or comment that starts at `i`,
/// or `None` when `i` starts none. Nothing inside one is template syntax; a
/// defined variable inside a string or a quoted name is an error.
fn skip_literal(
    sql: &str,
    i: usize,
    vars: &[Variable<'_>],
    postgres: bool,
) -> Result<Option<usize>, EngineError> {
    if let Some(end) = quoted_end(sql, i, postgres) {
        if names_defined_variable(sql.get(i..end).unwrap_or_default(), vars) {
            return Err(EngineError::TemplateVariableInString);
        }
        return Ok(Some(end));
    }
    Ok(comment_end(sql, i, postgres))
}

/// The index just past the string or quoted name that starts at `i`, or
/// `None` when `i` starts none. The guard walks a query with this and
/// `comment_end` too, so both must cut it where the server does.
pub(crate) fn quoted_end(sql: &str, i: usize, postgres: bool) -> Option<usize> {
    let bytes = sql.as_bytes();
    match bytes.get(i).copied()? {
        b'\'' | b'"' => Some(skip_quoted(bytes, i, backslash_escapes(bytes, i, postgres))),
        b'`' if !postgres => Some(skip_quoted(bytes, i, false)),
        b'$' if postgres => dollar_quote_end(bytes, i),
        _ => None,
    }
}

/// `quoted_end` for the comment that starts at `i`.
pub(crate) fn comment_end(sql: &str, i: usize, postgres: bool) -> Option<usize> {
    let bytes = sql.as_bytes();
    match (bytes.get(i).copied()?, bytes.get(i + 1).copied()) {
        (b'#', _) if !postgres => Some(skip_line(bytes, i, postgres)),
        (b'-', Some(b'-')) if postgres || is_dash_comment(bytes, i) => {
            Some(skip_line(bytes, i, postgres))
        }
        (b'/', Some(b'*')) => Some(skip_block_comment(bytes, i, postgres)),
        _ => None,
    }
}

/// Handles the `{{` at `start` and returns the index just past its `}}`.
fn replace_variable(
    sql: &str,
    start: usize,
    vars: &[Variable<'_>],
    block: Option<&mut Block>,
    out: &mut Rendered,
    kind: SourceKind,
) -> Result<usize, EngineError> {
    let end = find_close(sql.as_bytes(), start + 2).ok_or(EngineError::TemplateUnclosedVariable)?;
    let name = sql[start + 2..end].trim();
    let var = vars
        .iter()
        .find(|v| v.name == name)
        .ok_or(EngineError::TemplateUndefinedVariable)?;
    if !substitute(var, out, kind)? {
        match block {
            Some(open) => open.has_empty = true,
            None => return Err(EngineError::TemplateMissingValue),
        }
    }
    Ok(end + 2)
}

/// Writes the markers and binds for one variable. Returns false when the
/// variable has no value, leaving `out` untouched.
fn substitute(
    var: &Variable<'_>,
    out: &mut Rendered,
    kind: SourceKind,
) -> Result<bool, EngineError> {
    let count = var.values.iter().filter(|v| !v.is_empty()).count();
    if count == 0 {
        return Ok(false);
    }
    if !var.multiple && count > 1 {
        return Err(EngineError::TemplateNotMultiple);
    }
    if count > MAX_LIST_VALUES {
        return Err(EngineError::TemplateTooManyValues);
    }
    for (n, raw) in var.values.iter().filter(|v| !v.is_empty()).enumerate() {
        if n > 0 {
            out.sql.push_str(", ");
        }
        // PostgreSQL numbers its markers; the number comes from the binds
        // already kept, so a dropped optional block leaves no gap.
        match kind {
            SourceKind::MySql => out.sql.push('?'),
            SourceKind::Postgres => {
                let _ = write!(out.sql, "${}", out.binds.len() + 1);
            }
        }
        out.binds.push(parse_value(var.kind, raw)?);
    }
    Ok(true)
}

fn parse_value(kind: VarKind, raw: &str) -> Result<BindValue, EngineError> {
    match kind {
        VarKind::Text => Ok(BindValue::Text(raw.to_owned())),
        VarKind::Number => {
            let trimmed = raw.trim();
            // Integers stay exact: BIGINT ids above 2^53 would break as f64.
            if let Ok(int) = trimmed.parse::<i64>() {
                return Ok(BindValue::Int(int));
            }
            match trimmed.parse::<f64>() {
                Ok(float) if float.is_finite() => Ok(BindValue::Float(float)),
                _ => Err(EngineError::TemplateInvalidNumber),
            }
        }
        VarKind::Date => {
            let trimmed = raw.trim();
            if is_valid_date(trimmed) {
                Ok(BindValue::Date(trimmed.to_owned()))
            } else {
                Err(EngineError::TemplateInvalidDate)
            }
        }
    }
}

/// Strict `YYYY-MM-DD` with a real calendar day, so MySQL never receives a
/// date it would silently turn into `NULL` or `0000-00-00`.
fn is_valid_date(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b.get(4) != Some(&b'-') || b.get(7) != Some(&b'-') {
        return false;
    }
    let digits = |from: usize, to: usize| -> Option<u32> {
        let part = s.get(from..to)?;
        if !part.bytes().all(|c| c.is_ascii_digit()) {
            return None;
        }
        part.parse().ok()
    };
    let (Some(year), Some(month), Some(day)) = (digits(0, 4), digits(5, 7), digits(8, 10)) else {
        return false;
    };
    let leap = (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
    let days_in_month = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return false,
    };
    year > 0 && (1..=days_in_month).contains(&day)
}

/// True when a backslash escapes inside the quote that starts at `start`:
/// MySQL's string literals, and PostgreSQL's `E'...'` strings only.
fn backslash_escapes(bytes: &[u8], start: usize, postgres: bool) -> bool {
    match (bytes.get(start).copied(), postgres) {
        (Some(b'`'), _) => false,
        (_, false) => true,
        (Some(b'\''), true) => {
            let prefix = start.checked_sub(1).and_then(|i| bytes.get(i));
            let before = start.checked_sub(2).and_then(|i| bytes.get(i));
            matches!(prefix, Some(b'e' | b'E')) && !before.is_some_and(|&b| is_identifier_byte(b))
        }
        (_, true) => false,
    }
}

fn is_identifier_byte(byte: u8) -> bool {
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

/// Every name written as `{{name}}` in `text`, trimmed as `render_for` trims
/// it. Strings and comments are not skipped, so a caller asking which names
/// some SQL reads gets every one it could, never fewer.
pub fn names(text: &str) -> impl Iterator<Item = &str> {
    let mut rest = text;
    std::iter::from_fn(move || {
        let open = rest.find("{{")?;
        rest = rest.get(open + 2..).unwrap_or_default();
        let close = rest.find("}}")?;
        rest.get(..close).map(str::trim)
    })
}

/// True when `quoted` holds `{{name}}` for a defined variable. Other `{{`
/// text, such as JSON or a Metabase tag this template does not support, is
/// left alone.
fn names_defined_variable(quoted: &str, vars: &[Variable<'_>]) -> bool {
    names(quoted).any(|name| vars.iter().any(|v| v.name == name))
}

/// MySQL only treats `--` as a comment when whitespace or a control character
/// follows, so `5--1` stays arithmetic and its variables are still replaced.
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

fn find_close(bytes: &[u8], from: usize) -> Option<usize> {
    bytes
        .windows(2)
        .skip(from)
        .position(|w| w == b"}}")
        .map(|n| from + n)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn render_pg(sql: &str, vars: &[Variable<'_>]) -> Result<Rendered, EngineError> {
        render_for(sql, vars, SourceKind::Postgres)
    }

    fn vals(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| (*s).to_owned()).collect()
    }

    fn var<'a>(name: &'a str, kind: VarKind, values: &'a [String]) -> Variable<'a> {
        Variable {
            name,
            kind,
            multiple: false,
            values,
        }
    }

    fn list<'a>(name: &'a str, kind: VarKind, values: &'a [String]) -> Variable<'a> {
        Variable {
            multiple: true,
            ..var(name, kind, values)
        }
    }

    fn text(s: &str) -> BindValue {
        BindValue::Text(s.to_owned())
    }

    fn err(sql: &str, vars: &[Variable<'_>]) -> &'static str {
        render(sql, vars).unwrap_err().code()
    }

    #[test]
    fn replaces_variable_with_marker() {
        let v = vals(&["a"]);
        let out = render(
            "SELECT * FROM t WHERE c = {{ c }}",
            &[var("c", VarKind::Text, &v)],
        )
        .unwrap();
        assert_eq!(out.sql, "SELECT * FROM t WHERE c = ?");
        assert_eq!(out.binds, vec![text("a")]);
    }

    #[test]
    fn sql_without_template_is_unchanged() {
        let sql = "SELECT 'مرحبا', `عمود` FROM t";
        assert_eq!(render(sql, &[]).unwrap().sql, sql);
    }

    #[test]
    fn rejects_nested_block() {
        let v = vals(&["1"]);
        let vars = [var("a", VarKind::Number, &v)];
        assert_eq!(
            err("SELECT 1 [[ AND a = {{a}} [[ AND 1 ]] ]]", &vars),
            "template_nested_block"
        );
    }

    #[test]
    fn rejects_unclosed_block() {
        let v = vals(&["1"]);
        let vars = [var("a", VarKind::Number, &v)];
        assert_eq!(
            err("SELECT 1 WHERE 1 [[ AND a = {{a}}", &vars),
            "template_unclosed_block"
        );
    }

    #[test]
    fn rejects_unclosed_variable() {
        let v = vals(&["1"]);
        let vars = [var("a", VarKind::Number, &v)];
        assert_eq!(err("SELECT {{a", &vars), "template_unclosed_variable");
        assert_eq!(
            err("SELECT {{a} FROM t", &vars),
            "template_unclosed_variable"
        );
    }

    #[test]
    fn rejects_undefined_variable() {
        assert_eq!(
            err("SELECT {{missing}}", &[]),
            "template_undefined_variable"
        );
        // Undefined stays an error even inside a block that would be dropped.
        assert_eq!(
            err("SELECT 1 [[ AND {{missing}} ]]", &[]),
            "template_undefined_variable"
        );
    }

    #[test]
    fn list_limit_is_one_hundred() {
        let hundred: Vec<String> = (0..100).map(|n| n.to_string()).collect();
        let out = render("IN ({{ids}})", &[list("ids", VarKind::Number, &hundred)]).unwrap();
        assert_eq!(out.binds.len(), 100);
        assert_eq!(out.sql.matches('?').count(), 100);

        let too_many: Vec<String> = (0..101).map(|n| n.to_string()).collect();
        let vars = [list("ids", VarKind::Number, &too_many)];
        assert_eq!(err("IN ({{ids}})", &vars), "template_too_many_values");
    }

    #[test]
    fn single_variable_rejects_several_values() {
        let v = vals(&["a", "b"]);
        assert_eq!(
            err("{{c}}", &[var("c", VarKind::Text, &v)]),
            "template_not_multiple"
        );
    }

    #[test]
    fn rejects_bad_numbers() {
        for bad in ["abc", "1,5", "NaN", "inf", "1e400"] {
            let v = vals(&[bad]);
            assert_eq!(
                err("{{n}}", &[var("n", VarKind::Number, &v)]),
                "template_invalid_number",
                "{bad}"
            );
        }
    }

    #[test]
    fn parses_numbers_exactly() {
        let v = vals(&["9007199254740993", " -3 ", "2.5"]);
        let out = render("{{n}}", &[list("n", VarKind::Number, &v)]).unwrap();
        assert_eq!(
            out.binds,
            vec![
                BindValue::Int(9_007_199_254_740_993),
                BindValue::Int(-3),
                BindValue::Float(2.5)
            ]
        );
    }

    #[test]
    fn rejects_bad_dates() {
        for bad in [
            "2023-02-29",
            "2024-13-01",
            "2024-04-31",
            "2024-1-01",
            "0000-01-01",
            "2024/01/01",
            "today",
        ] {
            let v = vals(&[bad]);
            assert_eq!(
                err("{{d}}", &[var("d", VarKind::Date, &v)]),
                "template_invalid_date",
                "{bad}"
            );
        }
    }

    #[test]
    fn accepts_leap_day() {
        let v = vals(&["2024-02-29"]);
        let out = render("{{d}}", &[var("d", VarKind::Date, &v)]).unwrap();
        assert_eq!(out.binds, vec![BindValue::Date("2024-02-29".to_owned())]);
    }

    #[test]
    fn ignores_template_syntax_inside_strings() {
        let sql = r#"SELECT '[[ {{a}} ]]', 'it''s {{a}}', 'x\'{{a}}', "[[ {{a}}", "say ""{{a}}""""#;
        assert_eq!(render(sql, &[]).unwrap().sql, sql);
    }

    #[test]
    fn ignores_template_syntax_inside_backticks() {
        let sql = "SELECT `[[ {{a}} ]]`, `odd``{{a}}` FROM t";
        assert_eq!(render(sql, &[]).unwrap().sql, sql);
    }

    #[test]
    fn ignores_template_syntax_inside_comments() {
        let sql = "SELECT 1 -- [[ {{a}}\n# {{a}} ]]\n/* [[ {{a}} */ FROM t";
        assert_eq!(render(sql, &[]).unwrap().sql, sql);
    }

    #[test]
    fn rejects_defined_variable_inside_quotes() {
        let v = vals(&["x"]);
        let vars = [var("x", VarKind::Text, &v)];
        for sql in [
            "WHERE c LIKE '%{{x}}%'",
            "WHERE c LIKE \"%{{ x }}%\"",
            "SELECT `col_{{x}}` FROM t",
            "SELECT 1 [[ AND c = 'a{{x}}' ]]",
        ] {
            assert_eq!(err(sql, &vars), "template_variable_in_string", "{sql}");
        }
    }

    #[test]
    fn undefined_variable_inside_quotes_stays_text() {
        let v = vals(&["x"]);
        let vars = [var("x", VarKind::Text, &v)];
        let sql = "SELECT '{{y}}', \"{{ غير }}\", `{{z}}`, '{{x' FROM t";
        assert_eq!(render(sql, &vars).unwrap().sql, sql);
    }

    #[test]
    fn defined_variable_inside_comment_stays_text() {
        let v = vals(&["x"]);
        let vars = [var("x", VarKind::Text, &v)];
        let sql = "SELECT 1 -- '{{x}}'\n/* {{x}} */ # {{x}}\n";
        assert_eq!(render(sql, &vars).unwrap().sql, sql);
    }

    #[test]
    fn variable_concatenated_with_strings_is_replaced() {
        let v = vals(&["x"]);
        let out = render(
            "WHERE c LIKE CONCAT('%', {{x}}, '%')",
            &[var("x", VarKind::Text, &v)],
        )
        .unwrap();
        assert_eq!(out.sql, "WHERE c LIKE CONCAT('%', ?, '%')");
        assert_eq!(out.binds, vec![text("x")]);
    }

    #[test]
    fn quote_inside_comment_does_not_open_string() {
        let v = vals(&["1"]);
        let out = render(
            "SELECT 1 -- it's\nWHERE a = {{a}}",
            &[var("a", VarKind::Number, &v)],
        )
        .unwrap();
        assert_eq!(out.sql, "SELECT 1 -- it's\nWHERE a = ?");
    }

    #[test]
    fn double_dash_without_space_is_not_a_comment() {
        let v = vals(&["1"]);
        let out = render("SELECT 5--{{n}}", &[var("n", VarKind::Number, &v)]).unwrap();
        assert_eq!(out.sql, "SELECT 5--?");
    }

    #[test]
    fn unterminated_string_or_comment_reaches_end() {
        assert_eq!(
            render("SELECT 'abc {{a}}", &[]).unwrap().sql,
            "SELECT 'abc {{a}}"
        );
        assert_eq!(
            render("SELECT 1 /* {{a}}", &[]).unwrap().sql,
            "SELECT 1 /* {{a}}"
        );
    }

    #[test]
    fn required_value_outside_block_must_not_be_empty() {
        let none: Vec<String> = Vec::new();
        assert_eq!(
            err("WHERE a = {{a}}", &[var("a", VarKind::Text, &none)]),
            "template_missing_value"
        );
        let blank = vals(&[""]);
        assert_eq!(
            err("WHERE a = {{a}}", &[var("a", VarKind::Text, &blank)]),
            "template_missing_value"
        );
    }

    #[test]
    fn block_is_dropped_when_any_value_is_empty() {
        let a = vals(&["x"]);
        let none: Vec<String> = Vec::new();
        let vars = [var("a", VarKind::Text, &a), var("b", VarKind::Text, &none)];
        let out = render(
            "SELECT 1 WHERE 1 [[ AND a = {{a}} AND b = {{b}} ]] AND 2",
            &vars,
        )
        .unwrap();
        assert_eq!(out.sql, "SELECT 1 WHERE 1  AND 2");
        assert!(out.binds.is_empty());
    }

    #[test]
    fn block_is_kept_without_brackets_when_all_values_exist() {
        let a = vals(&["x"]);
        let vars = [var("a", VarKind::Text, &a)];
        let out = render("WHERE 1 [[ AND a = {{a}} ]]", &vars).unwrap();
        assert_eq!(out.sql, "WHERE 1  AND a = ? ");
        assert_eq!(out.binds, vec![text("x")]);
    }

    #[test]
    fn closing_brackets_outside_block_are_plain_text() {
        assert_eq!(
            render("SELECT a]] FROM t", &[]).unwrap().sql,
            "SELECT a]] FROM t"
        );
    }

    #[test]
    fn repeated_variable_binds_twice() {
        let v = vals(&["x"]);
        let out = render(
            "WHERE a = {{a}} OR b = {{a}}",
            &[var("a", VarKind::Text, &v)],
        )
        .unwrap();
        assert_eq!(out.sql, "WHERE a = ? OR b = ?");
        assert_eq!(out.binds, vec![text("x"), text("x")]);
    }

    #[test]
    fn bind_order_follows_markers_with_list_and_single() {
        let city = vals(&["Riyadh"]);
        let ids = vals(&["3", "", "1", "2"]);
        let since = vals(&["2024-01-31"]);
        let vars = [
            var("city", VarKind::Text, &city),
            list("ids", VarKind::Number, &ids),
            var("since", VarKind::Date, &since),
        ];
        let sql =
            "WHERE city = {{city}} AND id IN ({{ids}}) [[ AND d >= {{since}} ]] AND c2 = {{city}}";
        let out = render(sql, &vars).unwrap();
        assert_eq!(
            out.sql,
            "WHERE city = ? AND id IN (?, ?, ?)  AND d >= ?  AND c2 = ?"
        );
        assert_eq!(
            out.binds,
            vec![
                text("Riyadh"),
                BindValue::Int(3),
                BindValue::Int(1),
                BindValue::Int(2),
                BindValue::Date("2024-01-31".to_owned()),
                text("Riyadh"),
            ]
        );
    }

    #[test]
    fn postgres_numbers_its_markers_in_order() {
        let a = vals(&["1"]);
        let ids = vals(&["2", "3"]);
        let vars = [
            var("a", VarKind::Number, &a),
            list("ids", VarKind::Number, &ids),
        ];
        let out = render_pg("WHERE a = {{a}} AND id IN ({{ids}}) AND b = {{a}}", &vars).unwrap();
        assert_eq!(out.sql, "WHERE a = $1 AND id IN ($2, $3) AND b = $4");
        assert_eq!(out.binds.len(), 4);
    }

    #[test]
    fn a_dropped_postgres_block_leaves_no_gap_in_the_numbers() {
        let a = vals(&["1"]);
        let none = vals(&[""]);
        let b = vals(&["2"]);
        let vars = [
            var("a", VarKind::Number, &a),
            var("none", VarKind::Number, &none),
            var("b", VarKind::Number, &b),
        ];
        let out = render_pg(
            "WHERE a = {{a}} [[ AND x = {{b}} AND y = {{none}} ]] AND z = {{b}}",
            &vars,
        )
        .unwrap();
        assert_eq!(out.sql, "WHERE a = $1  AND z = $2");
        assert_eq!(out.binds, vec![BindValue::Int(1), BindValue::Int(2)]);
    }

    #[test]
    fn postgres_skips_dollar_quoted_text() {
        for sql in [
            "SELECT $$ {{a}} [[ ' $$",
            "SELECT $tag$ {{a}} $$ still inside $tag$",
            "SELECT $_t1$ {{a}} $_t1$",
        ] {
            assert_eq!(render_pg(sql, &[]).unwrap().sql, sql);
        }
        let v = vals(&["1"]);
        let vars = [var("a", VarKind::Number, &v)];
        assert_eq!(
            render_pg("SELECT $$ {{a}} $$", &vars),
            Err(EngineError::TemplateVariableInString)
        );
        // The first `$$` inside `$a$` does not close it.
        assert_eq!(
            render_pg("SELECT $a$ $$ {{a}} $a$", &vars),
            Err(EngineError::TemplateVariableInString)
        );
        let out = render_pg("SELECT $$x$$ || {{a}}", &vars).unwrap();
        assert_eq!(out.sql, "SELECT $$x$$ || $1");
    }

    #[test]
    fn a_dollar_marker_or_identifier_tail_is_not_a_quote() {
        let v = vals(&["1"]);
        let vars = [var("a", VarKind::Number, &v)];
        let out = render_pg("SELECT a$b$, $1 + {{a}}", &vars).unwrap();
        assert_eq!(out.sql, "SELECT a$b$, $1 + $1");
    }

    #[test]
    fn postgres_backslash_escapes_only_in_e_strings() {
        let v = vals(&["1"]);
        let vars = [var("a", VarKind::Number, &v)];
        // Plain string: the backslash is a character, so the quote closes it.
        let out = render_pg(r"SELECT 'a\' || {{a}}", &vars).unwrap();
        assert_eq!(out.sql, r"SELECT 'a\' || $1");
        // E string: the backslash hides the quote, the string goes on.
        assert_eq!(
            render_pg(r"SELECT E'it\'s {{a}}'", &vars),
            Err(EngineError::TemplateVariableInString)
        );
        // `e` at the end of an identifier is not an E prefix.
        let out = render_pg(r"SELECT name'a\' || {{a}}", &vars).unwrap();
        assert_eq!(out.sql, r"SELECT name'a\' || $1");
    }

    #[test]
    fn postgres_has_no_hash_comment_or_backtick_quote() {
        let v = vals(&["1"]);
        let vars = [var("a", VarKind::Number, &v)];
        let out = render_pg("SELECT '{}'::jsonb #> '{a}' = {{a}}", &vars).unwrap();
        assert_eq!(out.sql, "SELECT '{}'::jsonb #> '{a}' = $1");
        let out = render_pg("SELECT `x {{a}}", &vars).unwrap();
        assert_eq!(out.sql, "SELECT `x $1");
    }

    #[test]
    fn postgres_dash_dash_is_always_a_comment_and_block_comments_nest() {
        let v = vals(&["1"]);
        let vars = [var("a", VarKind::Number, &v)];
        let sql = "SELECT 5--{{a}}\n, 1";
        assert_eq!(render_pg(sql, &vars).unwrap().sql, sql);
        let sql = "SELECT /* a /* {{a}} */ {{a}} */ 1";
        assert_eq!(render_pg(sql, &vars).unwrap().sql, sql);
        // Closed after the inner comment: the variable is live again.
        let out = render_pg("SELECT /* /* */ */ {{a}}", &vars).unwrap();
        assert_eq!(out.sql, "SELECT /* /* */ */ $1");
    }

    #[test]
    fn postgres_double_quotes_are_identifiers() {
        let v = vals(&["1"]);
        let vars = [var("a", VarKind::Number, &v)];
        assert_eq!(
            render_pg("SELECT \"col {{a}}\"", &vars),
            Err(EngineError::TemplateVariableInString)
        );
        let out = render_pg("SELECT \"a\"\"b\" = {{a}}", &vars).unwrap();
        assert_eq!(out.sql, "SELECT \"a\"\"b\" = $1");
    }

    #[test]
    fn names_are_every_variable_written_wherever_it_stands() {
        let sql = "SELECT {{ a }} [[AND b = {{b}}]] -- {{c}}\n '{{d}}' {{e {{f}} {{g";
        let found: Vec<&str> = names(sql).collect();
        assert_eq!(found, ["a", "b", "c", "d", "e {{f", "f"]);
        assert_eq!(names("SELECT 1 }} {").count(), 0);
    }
}
