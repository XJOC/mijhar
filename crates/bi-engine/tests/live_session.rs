//! What a query leaves on a pooled connection, against a real server: `just
//! test-db` runs this on MySQL 8 and MariaDB 11. Whoever writes SQL shares
//! the pool with everyone whose cards read the same database.
#![cfg(feature = "live-db")]

mod leaving;

use std::time::Duration;

use bi_engine::executor::{Format, Query, execute};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{Connection, ProjectSource, SourceKind, Sources};
use leaving::left_after;

fn project() -> ProjectSource {
    ProjectSource {
        id: 1,
        kind: SourceKind::MySql,
        connection: Connection::EnvUrl("MIJHAR_TEST_URL".to_owned()),
        db_name: "mijhar_test".to_owned(),
        // One connection: the second query gets the first one's, if it kept it.
        max_connections: 1,
        limits: Limits {
            max_rows: 10,
            max_bytes: 1 << 18,
        },
        query_timeout: Duration::from_secs(10),
    }
}

/// The rows as the engine wrote them; empty when the query failed, so the
/// caller's assertion reports it.
async fn run(sources: &Sources, sql: &str) -> String {
    let query = Query {
        sql,
        vars: &[],
        format: Format::Json,
    };
    let execution = execute(sources, &QueryLimiter::new(1), &project(), &query).await;
    let bytes = execution
        .output
        .map(|output| output.chunks.concat())
        .unwrap_or_default();
    String::from_utf8_lossy(&bytes).into_owned()
}

#[tokio::test]
async fn a_user_variable_does_not_outlive_its_query() {
    let sources = Sources::new();
    let set = run(&sources, "SELECT @mijhar_left := 'theirs' AS v").await;
    assert!(set.contains("theirs"), "{set}");
    let read = run(&sources, "SELECT @mijhar_left AS v").await;
    assert!(read.contains("[[null]]"), "{read}");
}

/// Row numbers with a user variable are how MySQL reports were written
/// before window functions.
#[tokio::test]
async fn a_row_number_by_variable_still_counts() {
    let sql = "SELECT @row := @row + 1 AS n FROM numbers, (SELECT @row := 0) AS r \
               WHERE numbers.n <= 3";
    let sources = Sources::new();
    for _ in 0..2 {
        let out = run(&sources, sql).await;
        assert!(out.contains("[[1],[2],[3]]"), "{out}");
    }
}

/// A request the browser gives up on is dropped in the middle of the read, and
/// the pool takes a dropped connection back.
#[tokio::test]
async fn an_abandoned_query_leaves_no_variable_either() {
    let sources = Sources::new();
    // Sets the variable on the first row, then counts thirty million. The
    // pool is warmed first, so the time is the query's.
    run(&sources, "SELECT 1").await;
    let slow = "SELECT COUNT(*) FROM numbers a, numbers b, numbers c \
                WHERE c.n <= 30 AND (@mijhar_gone := 'theirs') IS NOT NULL";
    let abandoned = tokio::time::timeout(Duration::from_millis(200), run(&sources, slow)).await;
    assert!(abandoned.is_err(), "finished first: {abandoned:?}");
    let read = run(&sources, "SELECT @mijhar_gone AS v").await;
    assert!(read.contains("[[null]]"), "{read}");
}

/// The next query comes at once, to a pool of one connection. Whatever the server
/// still answers to the one that was left must not reach it. The server sends these
/// rows in parts that mostly end in the middle of one, and works on every row
/// for a while, so the run waits in the middle of rows too. The first is too
/// short to be parted.
#[tokio::test]
async fn a_query_left_at_any_point_spoils_no_other() {
    let sources = Sources::new();
    run(&sources, "SELECT 1").await;
    for waits in 0.. {
        // Another text each time: the server is not asked twice to prepare one.
        let sql = format!(
            "SELECT n, REPEAT('x', IF(n = 1, 1, 10000)) AS wide, {waits} AS waits, \
               (SELECT COUNT(*) FROM numbers a, numbers b \
                WHERE a.n <= 200 AND a.n * b.n > numbers.n) AS slow \
             FROM numbers WHERE n <= 10"
        );
        let ended = left_after(waits, run(&sources, &sql)).await;
        // One that lost its place would be given up after 10 seconds.
        let next = run(&sources, "SELECT 6 * 7 AS answer");
        let next = tokio::time::timeout(Duration::from_secs(5), next).await;
        assert!(
            next.is_ok_and(|next| next.contains("[[42]]")),
            "left after {waits} waits"
        );
        if let Some(rows) = ended {
            assert!(rows.len() > 90_000, "{} bytes", rows.len());
            assert!(waits > 5, "the rows came after {waits} waits");
            break;
        }
    }
}
