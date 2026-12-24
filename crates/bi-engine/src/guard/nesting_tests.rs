use std::ops::ControlFlow;
use std::sync::atomic::{AtomicUsize, Ordering};

use sqlparser::ast::{BinaryOperator, Expr, Statement, visit_expressions_mut};
use sqlparser::keywords::ALL_KEYWORDS;
use sqlparser::parser::{Parser, ParserError};
use sqlparser::tokenizer::{TokenWithSpan, Tokenizer};

use super::{LEVEL, MAX_STACK, MIN_LEVELS, avoid_copies, chains};
use crate::EngineError;
use crate::guard::{MAX_BYTES, check_for, dialect};
use crate::source::SourceKind::{self, MySql, Postgres, Sqlite};

/// A worker has 2 MiB, and this much is left for the guard whatever calls it.
/// A level takes many times as much in a debug build, so only a release build
/// tells whether what ships stands (`just test-stack`).
const WORKER_KIB: usize = if cfg!(debug_assertions) {
    AMPLE_KIB
} else {
    2048 - 128
};
const AMPLE_KIB: usize = 64 * 1024;

/// What comes first, the part that is repeated, what stands inside, what
/// closes each part, and what comes last.
type Shape<'a> = [&'a str; 5];

fn text([first, each, inside, close, last]: Shape, n: usize) -> String {
    [first, &each.repeat(n), inside, &close.repeat(n), last].concat()
}

/// An overflow ends the process, and says only the name of the thread.
fn on_a_stack<T: Send>(kib: usize, sql: &str, act: impl FnOnce() -> T + Send) -> T {
    let ends = (
        &sql[..sql.len().min(60)],
        &sql[sql.len().saturating_sub(40)..],
    );
    std::thread::scope(|scope| {
        std::thread::Builder::new()
            .name(format!("{} bytes, {ends:?}", sql.len()))
            .stack_size(kib * 1024)
            .spawn_scoped(scope, act)
            .unwrap()
            .join()
            .unwrap()
    })
}

fn judge(sql: &str, kind: SourceKind) -> Result<(), EngineError> {
    on_a_stack(WORKER_KIB, sql, || check_for(sql, "db_x", kind))
}

fn tokens(sql: &str, kind: SourceKind) -> Option<Vec<TokenWithSpan>> {
    let tokens = Tokenizer::new(dialect(kind), sql).tokenize_with_location();
    tokens.ok()
}

fn parse(
    tokens: &[TokenWithSpan],
    kind: SourceKind,
    levels: usize,
) -> Result<Vec<Statement>, ParserError> {
    Parser::new(dialect(kind))
        .with_recursion_limit(levels)
        .with_tokens_with_locations(tokens.to_vec())
        .parse_statements()
}

/// How often a shape may repeat its part before the guard calls it too long,
/// by twos: any two add the same, though one of them may add nothing (`BETWEEN
/// BETWEEN` in SQLite). Nothing for a text that is no SQL.
fn longest(shape: Shape, kind: SourceKind) -> Option<usize> {
    let size = |n| {
        let sql = text(shape, n);
        let mut tokens = tokens(&sql, kind)?;
        avoid_copies(&mut tokens, kind);
        let chains = chains(&tokens);
        // As many as the parser needs to say what it says at the most.
        let levels = on_a_stack(AMPLE_KIB, &sql, || {
            let whole = parse(&tokens, kind, MAX_STACK / LEVEL);
            (1..).find(|levels| parse(&tokens, kind, *levels) == whole)
        })?;
        Some([
            chains + levels * LEVEL,
            chains + MIN_LEVELS * LEVEL,
            sql.len(),
        ])
    };
    let (two, four) = (size(2)?, size(4)?);
    let most = |at: usize, limit: usize| {
        let room = limit.checked_sub(two[at])?;
        Some(2 + room / (four[at] - two[at]).max(1) * 2)
    };
    Some(
        most(0, MAX_STACK)?
            .min(most(1, MAX_STACK)?)
            .min(most(2, MAX_BYTES)?),
    )
}

/// The worker outlives the longest of a shape, which gets the answer that a
/// short one gets, and a longer one is refused.
fn stands(shape: Shape, kind: SourceKind) {
    let n = longest(shape, kind).unwrap_or_else(|| panic!("two of {shape:?}"));
    let judge = |n| judge(&text(shape, n), kind);
    assert_eq!(judge(n), judge(1), "{n} of {shape:?}");
    assert!(judge(n + 2).is_err(), "{} of {shape:?}", n + 2);
}

#[test]
fn a_worker_outlives_the_longest_chain_of_every_kind() {
    for (kind, first, link, last) in [
        (MySql, "SELECT x1", " + x1", ""),
        (MySql, "SELECT x1", " IS NULL", ""),
        (MySql, "SELECT x1 FROM t1 WHERE x1", " AND x1", ""),
        (MySql, "SELECT 1", " UNION SELECT 1", ""),
        (Postgres, "SELECT x1", "::int", ""),
        (Postgres, "SELECT CAST(x1 AS int", "[]", ")"),
        (Postgres, "SELECT CAST(x1 AS ARRAY<int", "[]", ">>)"),
        // Tables with no `ON` between them are read one inside the other.
        (MySql, "SELECT 1 FROM t1", " JOIN t1", ""),
        (
            Postgres,
            "SELECT 1 FROM t1",
            " LEFT JOIN t1 JOIN t1 ON 1",
            "",
        ),
        // At these words the parser would copy all it has of the expression.
        (MySql, "SELECT x1", " DIV x1", ""),
        (MySql, "SELECT x1", " * x1", " DIV x1"),
        (Sqlite, "SELECT x1", " GLOB x1", ""),
        (Sqlite, "SELECT x1", " || x1", " MATCH x1"),
        (Sqlite, "SELECT x1", " || x1", " REGEXP x1"),
    ] {
        stands([first, link, "", "", last], kind);
    }
}

/// `sqlparser` counts these, and the first four take the most of a level.
#[test]
fn a_worker_outlives_the_deepest_levels_of_every_kind() {
    const SETS: &str = "SELECT 1 UNION SELECT 1 INTERSECT ";
    for (kind, first, open, inside, close) in [
        (MySql, "", "{}(", "SELECT 1", ")"),
        (
            MySql,
            "",
            "{}(TABLE t1 UNION TABLE t1 INTERSECT (",
            "SELECT 1",
            "))",
        ),
        (
            MySql,
            "",
            "{}SELECT 1 FROM t1 STRAIGHT_JOIN (",
            "SELECT 1",
            ") t1",
        ),
        (MySql, "", "SELECT 1 FROM (", "SELECT 1", ") t1"),
        (MySql, "SELECT ", "(SELECT ", "1", ")"),
        (MySql, "SELECT ", "f1(", "x1", ")"),
        (MySql, "SELECT ", "CASE WHEN ", "1", " THEN 1 END"),
        (MySql, "SELECT ", "NOT ", "1", ""),
        (MySql, "SELECT ", "INTERVAL ", "1", " DAY"),
        (Postgres, "SELECT ", "ARRAY[", "x1", "]"),
        // The rest are not queries, and the parser reads them all the same.
        (MySql, "", "INSERT t1 ", "SELECT 1", ""),
        (MySql, "", "IF 1 THEN ", "SELECT 1;", " END IF;"),
        (
            Postgres,
            "",
            "CREATE RULE x1 AS ON INSERT TO t1 DO ",
            "SELECT 1",
            "",
        ),
        (
            Postgres,
            "",
            "CREATE FUNCTION f1() RETURNS INT BEGIN ATOMIC ",
            "SELECT 1;",
            " END;",
        ),
    ] {
        stands([first, &open.replace("{}", SETS), inside, close, ""], kind);
    }
}

/// `sqlparser` puts no limit on these.
#[test]
fn a_worker_outlives_the_deepest_brackets_that_nothing_counts() {
    let columns = "SELECT * FROM JSON_TABLE('[]', '$' COLUMNS(";
    let nested = "NESTED '$' COLUMNS(";
    stands([columns, nested, "x1 INT PATH '$'", ")", ")) t1"], MySql);
    stands(["CREATE USER u1 ", "x1=(", "x1=1", ")", ""], MySql);
}

/// A chain takes its part of the same stack at the bottom of the deepest text,
/// and there it is dropped too when an error follows it.
#[test]
fn a_worker_outlives_a_long_chain_inside_the_deepest_levels() {
    for (kind, query, link) in [
        (MySql, "SELECT 1 FROM t1", " JOIN t1"),
        (MySql, "SELECT x1", " + x1"),
    ] {
        for (first, open, close, last) in [
            ("", "SELECT 1 UNION SELECT 1 INTERSECT (", ")", ""),
            ("", "SELECT 1 FROM (", ") t1", ""),
            ("SELECT ", "f1((SELECT ", "))", ""),
            ("SELECT ", "CASE WHEN (SELECT ", ") THEN 1 END", ""),
            ("WITH x1 AS (SELECT 1) ", "INSERT t1 ", "", ""),
        ] {
            let query = if open.ends_with("SELECT ") {
                query.trim_start_matches("SELECT ")
            } else {
                query
            };
            let short = [query, link, link].concat();
            let deepest = longest([first, open, &short, close, last], kind).unwrap();
            for (depth, error) in [(1, ""), (deepest / 2, " 1 1"), (deepest, "")] {
                let first = [first, &open.repeat(depth), query].concat();
                let last = [error, &close.repeat(depth), last].concat();
                stands([&first, link, "", "", &last], kind);
            }
        }
    }
}

/// A new version of the parser brings words of its own, so none is named here:
/// each is tried in every place, as a chain and once at the end of one, where a
/// word that copies what is on its left takes the most.
#[test]
fn a_worker_outlives_the_longest_chain_of_every_word() {
    const OPERATORS: &str = "+ - * / // % || && | & ^ << >> < <= > >= = == <> != <=> := -> ->> \
        #> #>> #- @> <@ ? ?| ?& ~ ~* !~ !~* ~~ !~~ ^@ :: ::int[] [] [1] :a .a .* ; => @@ @ ! !! (1)";
    const PLACES: [[&str; 3]; 13] = [
        ["SELECT x1", " {} x1", ""],
        ["SELECT x1", " {} (x1)", ""],
        ["SELECT x1", " {}", ""],
        ["SELECT", " {}", " x1"],
        ["SELECT 1", " {} SELECT 1", ""],
        ["SELECT 1 FROM t1", " {} t1", ""],
        ["SELECT 1 FROM t1", " {} JOIN t1", ""],
        ["SELECT 1 FROM t1", " {} t1 JOIN t1 ON 1", ""],
        ["SELECT CAST(x1 AS int", " {}", ")"],
        ["SELECT CAST(x1 AS ARRAY<int", " {}", ">>)"],
        ["SELECT x1", " * x1", " {} x1"],
        ["SELECT 1", " UNION SELECT 1", " {} SELECT 1"],
        ["SELECT 1 FROM t1", " JOIN t1", " {} t1"],
    ];
    let words: Vec<&str> = ALL_KEYWORDS
        .iter()
        .copied()
        .chain(OPERATORS.split_whitespace())
        .collect();
    // A debug build is slow, and its stack is not the one that ships.
    let step = if cfg!(debug_assertions) { 211 } else { 1 };
    let (next, all) = (AtomicUsize::new(0), words.len() * PLACES.len() * 3);
    let work = || {
        while let Some(at) = Some(next.fetch_add(step, Ordering::Relaxed)).filter(|at| *at < all) {
            let kind = [MySql, Postgres, Sqlite][at % 3];
            let word = words[at / 3 / PLACES.len()];
            let [first, link, last] =
                PLACES[at / 3 % PLACES.len()].map(|part| part.replace("{}", word));
            let shape = [&first, &link, "", "", &last];
            if let Some(n) = longest(shape, kind) {
                let too_long = Err(EngineError::SqlTooLong);
                assert_ne!(judge(&text(shape, n), kind), too_long, "{n} of {shape:?}");
            }
        }
    };
    std::thread::scope(|scope| (0..4).for_each(|_| drop(scope.spawn(work))));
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
            let own = tokens(&sql, kind).unwrap();
            let mut read = own.clone();
            avoid_copies(&mut read, kind);
            let mut own = parse(&own, kind, 50).unwrap();
            let _ = visit_expressions_mut(&mut own, |expr| {
                let plain = match expr {
                    Expr::BinaryOp { left, op, right } => match op {
                        BinaryOperator::MyIntegerDivide => Expr::BinaryOp {
                            left: left.clone(),
                            op: BinaryOperator::Divide,
                            right: right.clone(),
                        },
                        BinaryOperator::Glob | BinaryOperator::Match | BinaryOperator::Regexp => {
                            Expr::Like {
                                negated: false,
                                any: false,
                                expr: left.clone(),
                                pattern: right.clone(),
                                escape_char: None,
                            }
                        }
                        _ => return ControlFlow::<()>::Continue(()),
                    },
                    _ => return ControlFlow::Continue(()),
                };
                *expr = plain;
                ControlFlow::Continue(())
            });
            assert_ne!(own, parse(&tokens(&sql, kind).unwrap(), kind, 50).unwrap());
            assert_eq!(parse(&read, kind, 50).unwrap(), own, "{sql}");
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
        assert_eq!(judge(sql, kind), Ok(()), "{sql}");
    }
}

#[test]
fn long_reports_pass() {
    for value in [
        ",12345678",
        ",'x'",
        ",\"x\"",
        ",0xAB",
        ",x1",
        ",t1.x1",
        ",(1)",
    ] {
        let list = value.repeat(10_000);
        let sql = format!("SELECT x1 FROM t1 WHERE x1 IN (1{list})");
        assert_eq!(judge(&sql, MySql), Ok(()), "{value}");
    }
    const SUM: &str = ", ROUND(SUM(CASE WHEN x1 = 'x' THEN x1 ELSE 0 END), 2)";
    const BRANCH: &str = " WHEN x1 IS NULL THEN x1";
    const QUERY: &str = " UNION ALL SELECT SUM(x1) DIV 60 FROM t1";
    for (kind, times, [first, each, last, close]) in [
        (MySql, 1_500, ["SELECT 1", SUM, " FROM t1", ""]),
        (MySql, 40, ["SELECT ", "IF(x1 = 1, 1, ", "2", ")"]),
        (
            MySql,
            150,
            ["SELECT 1 FROM t1", " LEFT JOIN t1 ON t1.x1 = 1", "", ""],
        ),
        (
            MySql,
            3_000,
            ["SELECT CASE", BRANCH, " ELSE x1 DIV 2 END FROM t1", ""],
        ),
        (
            MySql,
            3_000,
            [
                "SELECT 1 FROM t1 WHERE x1",
                " AND x1 = 1",
                " OR x1 DIV 2 = 1",
                "",
            ],
        ),
        (MySql, 1_500, ["SELECT 1", QUERY, "", ""]),
        (
            Sqlite,
            3_000,
            ["SELECT 1 FROM t1 WHERE x1", " AND x1 GLOB 'a*'", "", ""],
        ),
    ] {
        let sql = text([first, each, last, close, ""], times);
        assert_eq!(judge(&sql, kind), Ok(()), "{times} of {each}");
    }
}
