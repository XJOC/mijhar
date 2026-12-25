//! A call that looks like a column. PostgreSQL reads `s.f` as `f(s)` where `s`
//! is one value and not a row, so there the name of a column is judged as the
//! name of a function too.

use std::ops::ControlFlow;

use sqlparser::ast::{AccessExpr, Expr, Ident, ObjectName, ObjectNamePart, TableFactor};

use super::Guard;
use crate::source::SourceKind;
use crate::{EngineError, postgres};

/// What the walk has met of the two that make such a call. Either may come
/// first: the columns of a query stand before its `FROM`.
#[derive(Default)]
pub(super) struct Seen {
    /// Only a function gives its table's name one value.
    function_in_from: bool,
    /// `s.pg_sleep`, or a column that has such a name in a table.
    forbidden_name: bool,
}

impl Seen {
    pub(super) fn is_call(&self) -> bool {
        self.function_in_from && self.forbidden_name
    }
}

impl Guard<'_> {
    pub(super) fn note_table(&mut self, factor: &TableFactor) {
        self.seen.function_in_from |= match factor {
            TableFactor::Table { name, args, .. } => args.is_some() || is_bare_function(name),
            // `openjson` is a name like any other to PostgreSQL.
            TableFactor::Function { .. }
            | TableFactor::UNNEST { .. }
            | TableFactor::OpenJsonTable { .. } => true,
            _ => false,
        };
    }

    pub(super) fn note_column(&mut self, parts: &[Ident]) {
        let name = parts.last();
        self.seen.forbidden_name |= name.is_some_and(|name| self.is_forbidden_attribute(name));
    }

    /// `(x).f` and `x[1].f`, where `x` is any value, and `t.f[1]`, where `f` is
    /// a column as in `t.f`.
    pub(super) fn check_fields(
        &mut self,
        root: &Expr,
        chain: &[AccessExpr],
    ) -> ControlFlow<EngineError> {
        // MySQL has none of these. It reads names alone around a period, and one
        // of them was a value to the parser: `0x.t.a` is of the database `0x`.
        if self.kind == SourceKind::MySql {
            return ControlFlow::Break(EngineError::SqlUnsupported);
        }
        let mut after_a_value = !matches!(root, Expr::Identifier(_));
        for access in chain {
            match access {
                AccessExpr::Dot(Expr::Identifier(name)) if self.is_forbidden_attribute(name) => {
                    if after_a_value {
                        return ControlFlow::Break(EngineError::SqlForbiddenFunction);
                    }
                    self.seen.forbidden_name = true;
                }
                AccessExpr::Dot(Expr::Identifier(_)) => {}
                // Only a name follows a period, and the parser took a part of
                // one for a value: `s.N'x'` is of the type `s.nchar`.
                AccessExpr::Dot(_) => {
                    return ControlFlow::Break(EngineError::SqlUnsupported);
                }
                _ => after_a_value = true,
            }
        }
        ControlFlow::Continue(())
    }

    fn is_forbidden_attribute(&self, name: &Ident) -> bool {
        self.kind == SourceKind::Postgres && postgres::dialect::is_forbidden_attribute(&name.value)
    }
}

/// `FROM current_date AS d`.
fn is_bare_function(name: &ObjectName) -> bool {
    match name.0.as_slice() {
        [ObjectNamePart::Identifier(name)] => {
            name.quote_style.is_none() && postgres::dialect::is_bare_function(&name.value)
        }
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::super::check_for;
    use super::*;

    fn check(sql: &str) -> Result<(), EngineError> {
        check_for(sql, "db_x", SourceKind::Postgres)
    }

    #[test]
    fn a_call_written_as_a_column_is_a_call() {
        for sql in [
            "SELECT s.pg_sleep FROM generate_series(1, 2) AS s",
            "SELECT s.\"pg_sleep\" FROM generate_series(1, 2) AS s(n)",
            "SELECT s.ts_stat FROM unnest(ARRAY['x']) AS s",
            "SELECT s.ts_stat FROM openjson('x') AS s",
            "SELECT 1 FROM orders AS o, LATERAL unnest(o.tags) AS s WHERE s.to_regclass IS NULL",
            "SELECT id FROM orders ORDER BY (SELECT s.nextval FROM coalesce('x') AS s)",
            "WITH q AS (SELECT s.pg_sleep FROM generate_series(1, 2) AS s) SELECT * FROM q",
            "SELECT s.to_regclass FROM current_schema AS s",
            "SELECT s.pg_sleep_until FROM Current_Timestamp AS s, orders",
            "SELECT (s.ts_stat).word FROM unnest(ARRAY['x']) AS s",
            "SELECT s.ts_stat[1] FROM unnest(ARRAY['x']) AS s",
            "SELECT s.tags[1].ts_stat FROM orders AS s",
            "SELECT (s).ts_stat FROM orders AS s",
            "SELECT ('x'::text).ts_stat",
            "SELECT $1.ts_stat",
            "SELECT (ARRAY['x'])[1].ts_stat",
            "SELECT (lower(note)).\"dblink_exec\" FROM orders",
            "SELECT tags[1].to_regclass FROM orders",
        ] {
            assert_eq!(check(sql), Err(EngineError::SqlForbiddenFunction), "{sql}");
        }
        // Read by PostgreSQL, and not by the parser.
        for sql in [
            "SELECT (s).ts_stat.* FROM orders AS s",
            "SELECT s.ts_stat FROM ROWS FROM (unnest(ARRAY['x'])) AS s",
        ] {
            assert!(check(sql).is_err(), "{sql}");
        }
    }

    /// `0x` is a name to the server, and it refuses the rest of these.
    #[test]
    fn mysql_reads_names_alone_around_a_period() {
        for sql in [
            "SELECT 0x.orders.id FROM orders",
            "SELECT 0x .id FROM orders",
            "SELECT 0x.f(1)",
            "SELECT id FROM orders WHERE 0x.orders.id = 1",
            "SELECT id FROM orders ORDER BY 0x.orders.id",
            "SELECT 'x'.orders.id FROM orders",
            "SELECT TRUE.id FROM orders",
            "SELECT (orders).id FROM orders",
            "SELECT (SELECT id).other_db.users.id FROM orders",
            "SELECT tags[1] FROM orders",
        ] {
            let checked = check_for(sql, "db_x", SourceKind::MySql);
            assert_eq!(checked, Err(EngineError::SqlUnsupported), "{sql}");
        }
        for sql in [
            "SELECT o.id, db_x.orders.id, `o` . `id` FROM orders AS o, orders",
            "SELECT 2024_orders.id, date.id, 0x1F, x'1F', 1.5 FROM 2024_orders, date",
        ] {
            assert_eq!(check_for(sql, "db_x", SourceKind::MySql), Ok(()), "{sql}");
        }
    }

    /// A row has columns of any name, and no function that takes a row tells more.
    #[test]
    fn a_column_of_a_table_may_have_the_name_of_a_function() {
        for sql in [
            "SELECT m.pg_rating, s.to_region, w.lo_temp FROM films m, shipments s, weather w",
            "SELECT q.pg_rating FROM (SELECT pg_rating FROM films) AS q ORDER BY q.pg_rating",
            "SELECT o.user, d.day FROM orders AS o, generate_series(1, 2) AS d(day)",
            "SELECT (o.address).city, o.tags[1], (o.tags)[2] FROM orders AS o",
            "SELECT m.pg_tags[1], db_x.m.lo_temp[1:2] FROM db_x.m",
            "SELECT s.upper, s.length FROM unnest(ARRAY['x']) AS s",
            "SELECT d.date, m.rating FROM current_date AS d, films AS m",
            r#"SELECT d.pg_rating FROM "current_date" AS d"#,
        ] {
            assert_eq!(check(sql), Ok(()), "{sql}");
        }
        for kind in [SourceKind::MySql, SourceKind::Sqlite] {
            let sql = "SELECT s.ts_stat FROM json_each('[1]') AS s";
            assert_eq!(check_for(sql, "db_x", kind), Ok(()), "{kind:?}");
        }
    }
}
