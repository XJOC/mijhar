//! What a query leaves on a pooled connection, against a real server: `just
//! test-db` runs this on MySQL 8 and MariaDB 11. Whoever writes SQL shares
//! the pool with everyone whose cards read the same database.
#![cfg(feature = "live-db")]

use std::time::Duration;

use bi_engine::executor::{Format, Query, execute};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{Connection, ProjectSource, SourceKind, Sources};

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
            max_bytes: 1 << 16,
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
