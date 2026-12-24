use std::sync::atomic::{AtomicUsize, Ordering};

use sqlparser::keywords::ALL_KEYWORDS;
use sqlparser::tokenizer::Tokenizer;

use super::{MAX_STACK, stack};
use crate::EngineError;
use crate::guard::{MAX_BYTES, check_for, dialect};
use crate::source::SourceKind::{self, MySql, Postgres, Sqlite};

/// A worker has 2 MiB, and this much is left for the guard whatever calls it.
/// A level takes many times as much in a debug build, so only a release build
/// tells whether what ships stands (`just test-stack`).
const STACK_KIB: usize = if cfg!(debug_assertions) {
    64 * 1024
} else {
    2048 - 256
};

/// What comes first, the part that is repeated, what stands inside, what
/// closes each part, and what comes last.
type Shape<'a> = [&'a str; 5];

fn text([first, each, inside, close, last]: Shape, n: usize) -> String {
    [first, &each.repeat(n), inside, &close.repeat(n), last].concat()
}

fn judge(sql: &str, kind: SourceKind) -> Result<(), EngineError> {
    // An overflow ends the process, and says only the name of the thread.
    let ends = (
        &sql[..sql.len().min(60)],
        &sql[sql.len().saturating_sub(40)..],
    );
    std::thread::scope(|scope| {
        std::thread::Builder::new()
            .name(format!("{kind:?}, {} bytes, {ends:?}", sql.len()))
            .stack_size(STACK_KIB * 1024)
            .spawn_scoped(scope, || check_for(sql, "db_x", kind))
            .unwrap()
            .join()
            .unwrap()
    })
}

/// How often a shape may repeat its part before the guard calls it too long.
/// Each part adds the same, so two sizes tell the rest. Nothing for a text
/// that is no SQL, or too long with one part.
fn longest(shape: Shape, kind: SourceKind) -> Option<usize> {
    let size = |n| {
        let sql = text(shape, n);
        let tokens = Tokenizer::new(dialect(kind), &sql).tokenize_with_location();
        Some((stack(&tokens.ok()?, kind), sql.len()))
    };
    let ((stack, bytes), (more_stack, more_bytes)) = (size(1)?, size(2)?);
    let by_stack = MAX_STACK.checked_sub(stack)? / (more_stack - stack).max(1);
    let by_bytes = (MAX_BYTES - bytes) / (more_bytes - bytes);
    Some(1 + by_stack.min(by_bytes))
}

/// The worker outlives the longest of a shape, and the next is refused.
fn stands(shape: Shape, kind: SourceKind) {
    let n = longest(shape, kind).unwrap();
    let too_long = |n| judge(&text(shape, n), kind) == Err(EngineError::SqlTooLong);
    assert!(!too_long(n), "{n} of {shape:?}");
    assert!(too_long(n + 1), "{} of {shape:?}", n + 1);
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
        // At these words the parser copies all it has of the expression.
        (MySql, "SELECT x1", " DIV x1", ""),
        (MySql, "SELECT x1", " * x1", " DIV x1"),
        (MySql, "SELECT (SELECT 1", " UNION SELECT 1", ") DIV x1"),
        (MySql, "SELECT (SELECT 1 FROM t1", " JOIN t1", ") DIV x1"),
        (Sqlite, "SELECT x1", " GLOB x1", ""),
        (Sqlite, "SELECT x1", " || x1", " MATCH x1"),
        (Sqlite, "SELECT CASE x1", " WHEN 1 THEN 1", " END REGEXP x1"),
    ] {
        stands([first, link, "", "", last], kind);
    }
}

#[test]
fn a_worker_outlives_the_deepest_brackets_of_every_kind() {
    for (kind, first, open, inside, close, last) in [
        (MySql, "", "(SELECT 1 UNION ", "SELECT 1", ")", ""),
        (MySql, "SELECT ", "(SELECT ", "1", ")", ""),
        (MySql, "SELECT 1 FROM ", "(SELECT 1 FROM ", "t1", ") t1", ""),
        (MySql, "SELECT ", "f1(", "x1", ")", ""),
        (Postgres, "SELECT ", "ARRAY[", "x1", "]", ""),
        // `sqlparser` puts no limit on these, and the last is not a query.
        (
            MySql,
            "SELECT * FROM JSON_TABLE('[]', '$' COLUMNS(",
            "NESTED '$' COLUMNS(",
            "x1 INT PATH '$'",
            ")",
            ")) t1",
        ),
        (MySql, "CREATE USER u1 ", "x1=(", "x1=1", ")", ""),
    ] {
        stands([first, open, inside, close, last], kind);
    }
}

/// What a chain stands in takes of the same stack. The guard weighs brackets,
/// and leaves room for the levels `sqlparser` counts without one: the last four.
#[test]
fn a_worker_outlives_a_long_chain_inside_the_deepest_levels() {
    for (kind, query, link) in [
        (MySql, "SELECT 1 FROM t1", " JOIN t1"),
        (MySql, "SELECT x1", " DIV x1"),
        (MySql, "SELECT x1", " + x1"),
        (Sqlite, "SELECT x1", " GLOB x1"),
    ] {
        let value = &format!("({query}");
        for (first, open, inside, end, close) in [
            ("", "(SELECT 1 UNION ", query, "", ")"),
            ("", "SELECT (", query, "", ")"),
            ("", "SELECT 1 FROM (", query, "", ") t1"),
            ("SELECT ", "f1(", value, ")", ")"),
            ("SELECT ", "CASE WHEN f1(", value, ")", ") THEN 1 END"),
            ("SELECT ", "CASE WHEN ", value, ")", " THEN 1 END"),
            ("SELECT ", "NOT ", value, ")", ""),
            ("SELECT ", "- ", value, ")", ""),
            ("SELECT ", "INTERVAL ", value, ")", " DAY"),
        ] {
            let around = |depth| {
                (
                    [first, &open.repeat(depth), inside].concat(),
                    [end, &close.repeat(depth)].concat(),
                )
            };
            let accepted = |depth: &usize| {
                let (first, last) = around(*depth);
                judge(&text([&first, link, "", "", &last], 1), kind).is_ok()
            };
            let deepest = (1..50).rev().find(accepted).unwrap();
            for depth in [1, deepest / 2, deepest] {
                let (first, last) = around(depth);
                stands([&first, link, "", "", &last], kind);
            }
        }
    }
}

/// A new version of the parser brings words of its own, so none is named here:
/// each is tried in every place, as a chain and once at the end of one.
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
        ["SELECT (SELECT 1", " UNION SELECT 1", ") {} x1"],
        ["SELECT (SELECT 1 FROM t1", " JOIN t1", ") {} x1"],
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
            let place = PLACES[at / 3 % PLACES.len()];
            let [first, link, last] =
                place.map(|part| part.replace("{}", words[at / 3 / PLACES.len()]));
            let shape = [&first, &link, "", "", &last];
            if let Some(n) = longest(shape, kind) {
                assert_ne!(
                    judge(&text(shape, n), kind),
                    Err(EngineError::SqlTooLong),
                    "{shape:?}"
                );
            }
        }
    };
    std::thread::scope(|scope| (0..4).for_each(|_| drop(scope.spawn(work))));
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
    let conditions = " OR x1 = 1".repeat(4_000);
    let branches = " WHEN x1 = 'x' THEN 1".repeat(3_000);
    let joins = " LEFT JOIN t1 ON t1.x1 = 1".repeat(120);
    for sql in [
        // Only what is in the expression of a `DIV` counts as copied by it.
        format!("SELECT x1 DIV 2, 1 FROM t1 WHERE x1 = 1{conditions}"),
        format!("SELECT CASE{branches} END"),
        format!("SELECT x1 DIV 2 FROM t1{joins}"),
    ] {
        assert_eq!(judge(&sql, MySql), Ok(()), "{}", &sql[..60]);
    }
}
