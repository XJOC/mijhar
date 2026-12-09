//! The whole query path against a real server: `just test-db` runs this on
//! MySQL 8 and MariaDB 11 with MIJHAR_TEST_URL pointing at the reader user.
#![cfg(feature = "live-db")]

use std::time::Duration;

use bi_engine::EngineError;
use bi_engine::executor::{Execution, Format, Query, Status, execute};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{Connection, ProjectSource, SourceKind, Sources};
use bi_engine::template::{VarKind, Variable};

const FILTERED: &str = "SELECT n FROM numbers WHERE n <= {{max}} [[AND n >= {{min}}]] ORDER BY n";

fn project(max_rows: u64, max_bytes: usize, timeout: Duration) -> ProjectSource {
    ProjectSource {
        id: 1,
        kind: SourceKind::MySql,
        connection: Connection::EnvUrl("MIJHAR_TEST_URL".to_owned()),
        db_name: "mijhar_test".to_owned(),
        // One connection: if a cut connection went back dirty, the next
        // query on the same pool would get it.
        max_connections: 1,
        limits: Limits {
            max_rows,
            max_bytes,
        },
        query_timeout: timeout,
    }
}

fn roomy() -> ProjectSource {
    project(5000, 1 << 20, Duration::from_secs(10))
}

async fn run(sources: &Sources, project: &ProjectSource, sql: &str, format: Format) -> Execution {
    let query = Query {
        sql,
        vars: &[],
        format,
    };
    execute(sources, &QueryLimiter::new(4), project, &query).await
}

fn body(execution: &Execution) -> String {
    // Empty when there is no output, so the caller's assertion reports it.
    let bytes = execution
        .output
        .as_ref()
        .map(|output| output.chunks.concat())
        .unwrap_or_default();
    String::from_utf8_lossy(&bytes).into_owned()
}

async fn filtered(format: Format) -> Execution {
    let max = vec!["3".to_owned()];
    let min = vec![String::new()];
    let vars = [
        Variable {
            name: "max",
            kind: VarKind::Number,
            multiple: false,
            values: &max,
        },
        Variable {
            name: "min",
            kind: VarKind::Number,
            multiple: false,
            values: &min,
        },
    ];
    let query = Query {
        sql: FILTERED,
        vars: &vars,
        format,
    };
    execute(&Sources::new(), &QueryLimiter::new(4), &roomy(), &query).await
}

#[tokio::test]
async fn a_filtered_query_returns_json() {
    let execution = filtered(Format::Json).await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    let value: serde_json::Value = serde_json::from_str(&body(&execution)).unwrap();
    assert_eq!(
        value,
        serde_json::json!({"columns": ["n"], "rows": [[1], [2], [3]], "truncated": false})
    );
    assert_eq!(execution.rows, 3);
}

#[tokio::test]
async fn the_same_query_as_csv() {
    let execution = filtered(Format::Csv).await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    assert_eq!(body(&execution), "\u{feff}n\r\n1\r\n2\r\n3\r\n");
}

#[tokio::test]
async fn every_type_end_to_end() {
    let execution = run(
        &Sources::new(),
        &roomy(),
        "SELECT * FROM types ORDER BY id",
        Format::Json,
    )
    .await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    let text = body(&execution);
    assert!(text.contains(r#""18446744073709551615","-1234567890123456.7891",3.5,true,"abc","مرحبا بالعالم","2024-02-29","2024-05-06T07:08:09""#), "{text}");
}

/// A CSV export spells DATE, DATETIME and TIMESTAMP as MySQL prints them, so
/// Excel reads them as dates; a NULL row is empty fields, and text shaped like
/// a datetime keeps its `T`.
#[tokio::test]
async fn csv_dates_are_written_as_mysql_prints_them() {
    let sql = "SELECT c_date, c_datetime, c_ts, '2024-05-06T07:08:09' AS iso \
               FROM types ORDER BY id";
    let execution = run(&Sources::new(), &roomy(), sql, Format::Csv).await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    assert_eq!(
        body(&execution),
        "\u{feff}c_date,c_datetime,c_ts,iso\r\n\
         2024-02-29,2024-05-06 07:08:09,2024-05-06 07:08:09,2024-05-06T07:08:09\r\n\
         ,,,2024-05-06T07:08:09\r\n"
    );
}

/// A DECIMAL keeps its trailing zeros in JSON; FLOAT and DOUBLE stay numbers.
#[tokio::test]
async fn decimals_arrive_with_every_digit() {
    let sql = "SELECT CAST(47.10 AS DECIMAL(10, 2)) AS price, \
               CAST(0 AS DECIMAL(10, 2)) AS zero, CAST(-0.5 AS DECIMAL(4, 2)) AS neg, \
               CAST(0.1 AS FLOAT) AS f, CAST(47.1 AS DOUBLE) AS d";
    let execution = run(&Sources::new(), &roomy(), sql, Format::Json).await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    assert_eq!(
        body(&execution),
        r#"{"columns":["price","zero","neg","f","d"],"rows":[["47.10","0.00","-0.50",0.1,47.1]],"truncated":false}"#
    );
}

#[tokio::test]
async fn an_empty_result_still_names_its_columns() {
    let sql = "SELECT n, n * 2 AS twice FROM numbers WHERE n < 0";
    let execution = run(&Sources::new(), &roomy(), sql, Format::Json).await;
    assert_eq!(
        body(&execution),
        r#"{"columns":["n","twice"],"rows":[],"truncated":false}"#
    );
}

/// After a cut, the next query on the same one-connection pool still works.
async fn assert_pool_still_works(sources: &Sources, project: &ProjectSource) {
    let execution = run(
        sources,
        project,
        "SELECT COUNT(*) FROM numbers",
        Format::Json,
    )
    .await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    assert!(body(&execution).contains("[[1000]]"));
}

#[tokio::test]
async fn max_rows_cuts_and_keeps_the_pool_healthy() {
    let sources = Sources::new();
    let project = project(5, 1 << 20, Duration::from_secs(10));
    let execution = run(
        &sources,
        &project,
        "SELECT n FROM numbers ORDER BY n",
        Format::Json,
    )
    .await;
    assert_eq!(execution.status, Status::Truncated);
    assert_eq!(execution.rows, 5);
    assert!(body(&execution).ends_with(r#"[4],[5]],"truncated":true}"#));
    assert_pool_still_works(&sources, &project).await;
}

#[tokio::test]
async fn max_bytes_cuts_and_keeps_the_pool_healthy() {
    let sources = Sources::new();
    let project = project(5000, 200, Duration::from_secs(10));
    let execution = run(
        &sources,
        &project,
        "SELECT n FROM numbers ORDER BY n",
        Format::Csv,
    )
    .await;
    assert_eq!(execution.status, Status::Truncated);
    assert!(execution.rows > 0 && execution.rows < 1000);
    assert!(body(&execution).len() <= 200);
    assert_pool_still_works(&sources, &project).await;
}

#[tokio::test]
async fn delete_is_blocked_before_the_database() {
    let execution = run(
        &Sources::new(),
        &roomy(),
        "DELETE FROM numbers",
        Format::Json,
    )
    .await;
    assert_eq!(execution.status, Status::Blocked);
    assert_eq!(execution.error, Some(EngineError::SqlNotSelect));
}

#[tokio::test]
async fn a_slow_query_times_out_on_the_server() {
    let sources = Sources::new();
    let project = project(5000, 1 << 20, Duration::from_millis(500));
    let sql = "SELECT SUM(a.n * b.n + c.n) FROM numbers a, numbers b, numbers c";
    let execution = run(&sources, &project, sql, Format::Json).await;
    assert_eq!(execution.status, Status::Timeout, "{:?}", execution.error);
    assert_eq!(execution.error, Some(EngineError::QueryTimeout));
    // Well before the Rust deadline (timeout + 1 s): the server stopped it.
    assert!(
        execution.duration < Duration::from_millis(1200),
        "{:?}",
        execution.duration
    );
    assert_pool_still_works(&sources, &project).await;
}

#[tokio::test]
async fn a_server_error_is_reported_by_code_only() {
    let execution = run(
        &Sources::new(),
        &roomy(),
        "SELECT no_such_column FROM numbers",
        Format::Json,
    )
    .await;
    assert_eq!(execution.status, Status::Error);
    assert_eq!(execution.error, Some(EngineError::QueryFailed));
}
