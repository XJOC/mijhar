use std::ops::ControlFlow;

use sqlparser::ast::{BinaryOperator, Expr, Statement, visit_expressions_mut};
use sqlparser::parser::Parser;
use sqlparser::tokenizer::{TokenWithSpan, Tokenizer};

use super::avoid_copies;
use crate::guard::{check_for, dialect};
use crate::source::SourceKind::{self, MySql, Sqlite};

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
            avoid_copies(&mut read, kind);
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
