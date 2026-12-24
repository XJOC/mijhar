use std::sync::atomic::{AtomicUsize, Ordering};

use sqlparser::keywords::ALL_KEYWORDS;
use sqlparser::parser::Parser;
use sqlparser::tokenizer::Tokenizer;

use super::{LEVEL, MAX_STACK, MIN_LEVELS, chains};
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

/// How many levels the parser needs to say of a text what it says at the most.
fn levels_of(sql: &str, kind: SourceKind) -> usize {
    on_a_stack(AMPLE_KIB, sql, || {
        let read = |levels| {
            let parser = Parser::new(dialect(kind)).with_recursion_limit(levels);
            parser.try_with_sql(sql)?.parse_statements()
        };
        let whole = read(MAX_STACK / LEVEL);
        (1..).find(|levels| read(*levels) == whole).unwrap()
    })
}

/// How often a shape may repeat its part before the guard calls it too long.
/// Each part adds the same, or each two do (`BETWEEN BETWEEN` in SQLite), so
/// two sizes tell the rest. Nothing for a text that is no SQL.
fn longest(shape: Shape, kind: SourceKind) -> Option<usize> {
    let size = |n| {
        let sql = text(shape, n);
        let tokens = Tokenizer::new(dialect(kind), &sql).tokenize_with_location();
        let chains = chains(&tokens.ok()?, kind);
        let levels = levels_of(&sql, kind) * LEVEL;
        Some([chains + levels, chains + MIN_LEVELS * LEVEL, sql.len()])
    };
    let (two, four) = (size(2)?, size(4)?);
    let most = |at: usize, limit: usize| {
        let room = limit.checked_sub(two[at])?;
        Some(2 + room * 2 / (four[at] - two[at]).max(1))
    };
    Some(
        most(0, MAX_STACK)?
            .min(most(1, MAX_STACK)?)
            .min(most(2, MAX_BYTES)?),
    )
}

/// The worker outlives the longest of a shape, which gets the answer that a
/// short one gets, and the next is refused.
fn stands(shape: Shape, kind: SourceKind) {
    let n = longest(shape, kind).unwrap_or_else(|| panic!("two of {shape:?}"));
    let judge = |n| judge(&text(shape, n), kind);
    assert_eq!(judge(n), judge(1), "{n} of {shape:?}");
    assert!(judge(n + 1).is_err(), "{} of {shape:?}", n + 1);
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
        (MySql, "SELECT INTERVAL x1", " * x1", " OR x1 DAY DIV x1"),
        (MySql, "SELECT CASE WHEN x1", " * x1", " THEN 1 END DIV x1"),
        (MySql, "SELECT (SELECT 1", " UNION SELECT 1", ") DIV x1"),
        (MySql, "SELECT (SELECT 1 FROM t1", " JOIN t1", ") DIV x1"),
        (Sqlite, "SELECT x1", " GLOB x1", ""),
        (Sqlite, "SELECT x1", " || x1", " MATCH x1"),
        (Sqlite, "SELECT x1 BETWEEN x1", " + x1", " AND 1 GLOB x1"),
        (Sqlite, "SELECT CASE x1", " WHEN 1 THEN 1", " END REGEXP x1"),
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
        (MySql, "SELECT x1", " DIV x1"),
        (MySql, "SELECT x1", " + x1"),
        (Sqlite, "SELECT x1", " GLOB x1"),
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
/// each is tried in every place, as a chain and once at the end of one, and as
/// a name too, which nearly all may be.
#[test]
fn a_worker_outlives_the_longest_chain_of_every_word() {
    const OPERATORS: &str = "+ - * / // % || && | & ^ << >> < <= > >= = == <> != <=> := -> ->> \
        #> #>> #- @> <@ ? ?| ?& ~ ~* !~ !~* ~~ !~~ ^@ :: ::int[] [] [1] :a .a .* ; => @@ @ ! !! (1)";
    // `COPY` stands for a word that copies all it has of an expression.
    const PLACES: [[&str; 3]; 18] = [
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
        ["SELECT x1", " {} x1", " COPY x1"],
        ["SELECT x1", " * {}", " COPY x1"],
        ["SELECT x1", " * x1", " {} x1"],
        ["SELECT x1", " * x1", " {} x1 COPY x1"],
        ["SELECT x1", " * x1", " * {} COPY x1"],
        ["SELECT CASE x1", " WHEN {} THEN x1", " END COPY x1"],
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
            let (kind, copy) = [(MySql, "DIV"), (Postgres, "DIV"), (Sqlite, "GLOB")][at % 3];
            let word = words[at / 3 / PLACES.len()];
            let [first, link, last] = PLACES[at / 3 % PLACES.len()]
                .map(|part| part.replace("{}", word).replace("COPY", copy));
            let shape = [&first, &link, "", "", &last];
            if let Some(n) = longest(shape, kind) {
                let too_long = Err(EngineError::SqlTooLong);
                assert_ne!(judge(&text(shape, n), kind), too_long, "{n} of {shape:?}");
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
    for (kind, first, each, last) in [
        (
            MySql,
            "SELECT 1",
            ", ROUND(SUM(CASE WHEN x1 = 'x' THEN x1 ELSE 0 END), 2)",
            " FROM t1",
        ),
        (MySql, "SELECT x1 FROM t1", " LEFT JOIN t1 ON t1.x1 = 1", ""),
        (MySql, "SELECT ", "IF(x1 = 1, 1, ", "2"),
        // Only what a word such as `DIV` copies counts as copied: not another
        // condition, branch or query.
        (
            MySql,
            "SELECT x1 DIV 2 FROM t1 WHERE x1",
            " OR x1 = 1",
            " AND x1 DIV 2 = 1",
        ),
        (
            MySql,
            "SELECT CASE",
            " WHEN x1 = 'x' THEN 1",
            " ELSE x1 DIV 2 END FROM t1 WHERE x1 DIV 2 = 1",
        ),
        (
            MySql,
            "SELECT 1",
            " UNION ALL SELECT SUM(x1) DIV 60 FROM t1",
            "",
        ),
        (Sqlite, "SELECT x1 FROM t1 WHERE x1", " OR x1 GLOB 'a*'", ""),
    ] {
        let (times, close) = match each {
            each if each.contains("JOIN") => (150, ""),
            each if each.contains("IF(") => (40, ")"),
            _ => (1_500, ""),
        };
        let sql = text([first, each, last, close, ""], times);
        assert_eq!(judge(&sql, kind), Ok(()), "{times} of {each}");
    }
}
