//! The rows behind a clicked mark: the card's rows source wrapped in one
//! more condition. The column is quoted as the explorer quotes a name and
//! the value is bound, so neither can change the shape of the query.

use crate::EngineError;
use crate::dialect::{marker, quote};
use crate::source::SourceKind;
use crate::template::{BindValue, Rendered};

/// The alias of the wrapped query. A name the wrapper owns, so it cannot
/// collide with one in the rows source, whose own aliases stay inside.
const ALIAS: &str = "mijhar_rows";

/// The condition a click adds: rows whose `column` equals `value`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RowsBy<'a> {
    pub column: &'a str,
    pub value: &'a str,
}

/// Wraps the rendered rows source. Trailing whitespace and `;` go, since a
/// statement end inside the parentheses would not parse. The newline before
/// the closing parenthesis ends a `--` comment on the source's last line,
/// which would otherwise swallow it.
///
/// The marker follows the source's own variables, so PostgreSQL numbers it
/// after the last of them. PostgreSQL declares the bound text as `text` and
/// does not compare it with a number or a date, so the column is cast to
/// text there, and in SQLite, where a column the source computes has no type
/// to turn the text into the number it holds. A column the source does not
/// return is the database's error.
pub(crate) fn wrap(
    rendered: Rendered,
    by: &RowsBy<'_>,
    kind: SourceKind,
) -> Result<Rendered, EngineError> {
    let Rendered { sql, mut binds } = rendered;
    let source = sql.trim_end_matches(|c: char| c.is_whitespace() || c == ';');
    if source.trim().is_empty() {
        return Err(EngineError::SqlEmpty);
    }
    let column = format!("{ALIAS}.{}", quote(by.column, kind));
    let column = match kind {
        SourceKind::MySql => column,
        SourceKind::Postgres => format!("CAST({column} AS text)"),
        SourceKind::Sqlite => format!("CAST({column} AS TEXT)"),
    };
    let sql = format!(
        "SELECT * FROM (\n{source}\n) AS {ALIAS} WHERE {column} = {}",
        marker(kind, binds.len())
    );
    binds.push(BindValue::Text(by.value.to_owned()));
    Ok(Rendered { sql, binds })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rendered(sql: &str, binds: Vec<BindValue>) -> Rendered {
        Rendered {
            sql: sql.to_owned(),
            binds,
        }
    }

    fn by<'a>(column: &'a str, value: &'a str) -> RowsBy<'a> {
        RowsBy { column, value }
    }

    fn text(value: &str) -> BindValue {
        BindValue::Text(value.to_owned())
    }

    fn mysql(sql: &str, column: &str) -> Result<Rendered, EngineError> {
        wrap(rendered(sql, vec![]), &by(column, "x"), SourceKind::MySql)
    }

    #[test]
    fn a_mysql_source_is_wrapped_with_one_bound_condition() {
        let out = wrap(
            rendered("SELECT city, total FROM orders", vec![]),
            &by("city", "الرياض"),
            SourceKind::MySql,
        )
        .unwrap();
        assert_eq!(
            out.sql,
            "SELECT * FROM (\nSELECT city, total FROM orders\n) AS mijhar_rows \
             WHERE mijhar_rows.`city` = ?"
        );
        assert_eq!(out.binds, [text("الرياض")]);
    }

    #[test]
    fn trailing_semicolons_and_whitespace_are_dropped_wherever_they_sit() {
        for tail in [";", " ;", ";\n", "  ;  ;\t\n", "\n\n", " "] {
            let out = mysql(&format!("SELECT 1{tail}"), "a").unwrap();
            assert!(
                out.sql.contains("(\nSELECT 1\n) AS"),
                "{tail:?}: {}",
                out.sql
            );
        }
        // Leading space and a semicolon inside the statement stay.
        let out = mysql("  SELECT ';' AS a ;", "a").unwrap();
        assert!(out.sql.contains("(\n  SELECT ';' AS a\n)"), "{}", out.sql);
    }

    #[test]
    fn a_line_comment_on_the_last_line_cannot_swallow_the_closing_parenthesis() {
        let out = mysql("SELECT 1 AS a -- the end", "a").unwrap();
        assert!(
            out.sql.contains("-- the end\n) AS mijhar_rows"),
            "{}",
            out.sql
        );
        let out = mysql("SELECT 1 AS a # the end;", "a").unwrap();
        assert!(
            out.sql.contains("# the end\n) AS mijhar_rows"),
            "{}",
            out.sql
        );
    }

    #[test]
    fn a_quote_in_the_name_is_doubled_and_an_arabic_name_is_kept() {
        let out = mysql("SELECT 1", "a`b").unwrap();
        assert!(out.sql.ends_with("mijhar_rows.`a``b` = ?"), "{}", out.sql);
        let out = mysql("SELECT 1", "المدينة").unwrap();
        assert!(
            out.sql.ends_with("mijhar_rows.`المدينة` = ?"),
            "{}",
            out.sql
        );
        // A name that tries to close the quote and add SQL stays one name.
        let out = mysql("SELECT 1", "x` = 1 OR `1").unwrap();
        assert!(
            out.sql.ends_with("mijhar_rows.`x`` = 1 OR ``1` = ?"),
            "{}",
            out.sql
        );
    }

    #[test]
    fn the_value_is_bound_and_never_in_the_text() {
        let value = "x' OR 1=1 -- ";
        let out = wrap(
            rendered("SELECT 1 AS a", vec![]),
            &by("a", value),
            SourceKind::MySql,
        )
        .unwrap();
        assert!(!out.sql.contains("OR 1=1"));
        assert_eq!(out.binds, [text(value)]);
    }

    #[test]
    fn a_postgres_marker_follows_the_last_variable_of_the_source() {
        let out = wrap(
            rendered(
                "SELECT * FROM orders WHERE a = $1 AND b = $2;",
                vec![BindValue::Int(1), text("b")],
            ),
            &by("city", "Riyadh"),
            SourceKind::Postgres,
        )
        .unwrap();
        assert_eq!(
            out.sql,
            "SELECT * FROM (\nSELECT * FROM orders WHERE a = $1 AND b = $2\n) AS mijhar_rows \
             WHERE CAST(mijhar_rows.\"city\" AS text) = $3"
        );
        assert_eq!(out.binds, [BindValue::Int(1), text("b"), text("Riyadh")]);
        let first = wrap(
            rendered("SELECT 1", vec![]),
            &by("a\"b", "v"),
            SourceKind::Postgres,
        )
        .unwrap();
        assert!(
            first
                .sql
                .ends_with("CAST(mijhar_rows.\"a\"\"b\" AS text) = $1")
        );
    }

    #[test]
    fn mysql_markers_do_not_count() {
        let out = wrap(
            rendered("SELECT * FROM t WHERE a = ?", vec![BindValue::Int(1)]),
            &by("a", "v"),
            SourceKind::MySql,
        )
        .unwrap();
        assert_eq!(out.binds, [BindValue::Int(1), text("v")]);
        assert!(out.sql.ends_with("= ?"));
    }

    #[test]
    fn a_source_with_nothing_left_is_empty() {
        for sql in ["", "  ", ";", " ;\n; "] {
            assert_eq!(mysql(sql, "a"), Err(EngineError::SqlEmpty), "{sql:?}");
        }
    }

    #[test]
    fn a_sqlite_source_is_wrapped_with_the_column_cast_to_text() {
        let out = wrap(
            rendered(
                "SELECT id % 2 AS half FROM t WHERE a = ?",
                vec![BindValue::Int(1)],
            ),
            &by("half", "1"),
            SourceKind::Sqlite,
        )
        .unwrap();
        assert_eq!(
            out.sql,
            "SELECT * FROM (\nSELECT id % 2 AS half FROM t WHERE a = ?\n) AS mijhar_rows \
             WHERE CAST(mijhar_rows.\"half\" AS TEXT) = ?"
        );
        assert_eq!(out.binds, [BindValue::Int(1), text("1")]);
        // A line comment on the last line cannot swallow the parenthesis.
        let out = wrap(
            rendered("SELECT 1 AS a -- the end", vec![]),
            &by("a", "1"),
            SourceKind::Sqlite,
        )
        .unwrap();
        assert!(
            out.sql.contains("-- the end\n) AS mijhar_rows"),
            "{}",
            out.sql
        );
    }
}
