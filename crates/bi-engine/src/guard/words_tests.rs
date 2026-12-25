use std::ops::ControlFlow;

use sqlparser::ast::{BinaryOperator, Expr, Statement, visit_expressions_mut};
use sqlparser::parser::Parser;
use sqlparser::tokenizer::{TokenWithSpan, Tokenizer};

use super::settle;
use crate::EngineError::{SqlForeignDatabase, SqlUnsupported};
use crate::guard::{check_for, dialect};
use crate::source::SourceKind::{self, MySql, Postgres, Sqlite};

fn parse(tokens: Vec<TokenWithSpan>, kind: SourceKind) -> Vec<Statement> {
    let mut parser = Parser::new(dialect(kind)).with_tokens_with_locations(tokens);
    parser.parse_statements().unwrap()
}

/// What the guard judges is the tree of the words that the database reads.
#[test]
fn a_query_read_without_copies_makes_the_same_tree() {
    for (kind, word) in [
        (MySql, "DIV"),
        (Sqlite, "GLOB"),
        (Sqlite, "MATCH"),
        (Sqlite, "REGEXP"),
    ] {
        for other in [
            "+",
            "*",
            "%",
            "||",
            "&",
            "<<",
            "=",
            "<",
            "<>",
            "LIKE",
            "NOT LIKE",
            "AND",
            "OR",
            "BETWEEN 1 AND",
            word,
        ] {
            let sql = format!(
                "SELECT x1 {other} x2 {word} x3 {other} x4 FROM t1 \
                 WHERE NOT -x1 {word} f1(x1) {other} t1.{word} ORDER BY x1 {word} (SELECT x1)"
            );
            let words = Tokenizer::new(dialect(kind), &sql).tokenize_with_location();
            let words = words.unwrap();
            let mut read = words.clone();
            settle(&mut read, kind);
            let mut expected = parse(words.clone(), kind);
            let _ = visit_expressions_mut(&mut expected, |expr| {
                if let Expr::BinaryOp { left, op, right } = expr {
                    let (left, right) = (left.clone(), right.clone());
                    match op {
                        BinaryOperator::MyIntegerDivide => *op = BinaryOperator::Divide,
                        BinaryOperator::Glob | BinaryOperator::Match | BinaryOperator::Regexp => {
                            *expr = Expr::Like {
                                negated: false,
                                any: false,
                                expr: left,
                                pattern: right,
                                escape_char: None,
                            }
                        }
                        _ => {}
                    }
                }
                ControlFlow::<()>::Continue(())
            });
            assert_ne!(expected, parse(words, kind), "{sql}");
            assert_eq!(expected, parse(read, kind), "{sql}");
        }
    }
}

/// SQLite lets each of them name a column, a table or a function.
#[test]
fn a_name_stays_a_name_where_an_operator_is_read_as_another() {
    for (kind, sql) in [
        (MySql, "SELECT t1.div, t1.DIV DIV 2 FROM t1"),
        (Sqlite, "SELECT glob, t1.match, regexp AS glob FROM t1"),
        (
            Sqlite,
            "SELECT id AS glob FROM match JOIN regexp AS glob ON 1",
        ),
        (
            Sqlite,
            "SELECT glob('a*', name), name NOT GLOB 'a*' FROM t1",
        ),
    ] {
        assert_eq!(check_for(sql, "db_x", kind), Ok(()), "{sql}");
    }
}

/// Tables of plans have this column. The parser takes the next word for the
/// length of an interval, `FROM` too.
#[test]
fn a_column_may_have_the_name_interval() {
    for kind in [Postgres, Sqlite] {
        for sql in [
            "SELECT id, interval FROM plans ORDER BY interval",
            "SELECT DISTINCT interval AS period, COUNT(*) FROM plans GROUP BY interval",
            "SELECT p.interval, interval period, interval \"Period\" FROM plans AS p",
            "SELECT id FROM plans WHERE interval IS NOT NULL AND interval = 'month'",
            "SELECT id FROM plans WHERE interval IN (SELECT interval FROM plans)",
        ] {
            assert_eq!(check_for(sql, "db_x", kind), Ok(()), "{kind:?} {sql}");
        }
        let sql = "SELECT id FROM plans WHERE interval IN (SELECT id FROM other_db.users)";
        assert_eq!(check_for(sql, "db_x", kind), Err(SqlForeignDatabase));
    }
    for (kind, sql) in [
        (
            Postgres,
            "SELECT day - INTERVAL '1 day' x1, x2::interval x2, x3::interval day to second FROM t1",
        ),
        (MySql, "SELECT day - INTERVAL x1 DAY FROM t1"),
    ] {
        assert_eq!(check_for(sql, "db_x", kind), Ok(()), "{kind:?} {sql}");
    }
}

/// Reports name the last day so, and only MySQL and SQLite have a column of
/// that name without quotes.
#[test]
fn an_end_is_a_name_until_a_case_comes() {
    for kind in [MySql, Postgres, Sqlite] {
        for sql in [
            "SELECT MIN(day) start, MAX(day) end FROM orders",
            "SELECT MAX(day) end",
            "SELECT t1.case, MAX(day) end FROM t1",
            "SELECT CASE WHEN end > 1 THEN end ELSE x1 END, MAX(day) AS end FROM t1 AS \"end\"",
        ] {
            assert_eq!(check_for(sql, "db_x", kind), Ok(()), "{kind:?} {sql}");
        }
    }
    let sql = "SELECT CASE WHEN x1 > 1 THEN 1 END AS x1, MAX(day) end FROM t1";
    assert_eq!(check_for(sql, "db_x", MySql), Err(SqlUnsupported));
}

/// `COLLATE` is a label to PostgreSQL there, and `FOR` starts a lock. The parser
/// took them for an operator and the name after it.
#[test]
fn a_lock_is_not_taken_for_a_name() {
    let sql = "SELECT x1 COLLATE FOR UPDATE";
    assert_eq!(check_for(sql, "db_x", Postgres), Err(SqlUnsupported));
    for kind in [MySql, Postgres] {
        let sql = "SELECT t1.for, SUBSTRING(name FROM 1 FOR 2) FROM t1";
        assert_eq!(check_for(sql, "db_x", kind), Ok(()), "{kind:?} {sql}");
    }
    // SQLite locks no rows, so the word may be a name.
    let sql = "SELECT for, t1.for, x1 AS for FROM t1 JOIN for ON for = 1";
    assert_eq!(check_for(sql, "db_x", Sqlite), Ok(()));
}
