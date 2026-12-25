//! The whole query path against a real PostgreSQL server: `just test-db`
//! runs this with MIJHAR_TEST_URL pointing at the reader user of schema
//! `shop`.
#![cfg(feature = "live-postgres")]

mod leaving;

use std::time::Duration;

use bi_engine::EngineError;
use bi_engine::drill::RowsBy;
use bi_engine::executor::{Execution, Format, Query, Status, execute, execute_by};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{Connection, ProjectSource, SourceKind, Sources};
use bi_engine::template::{VarKind, Variable};
use leaving::left_after;
use serde_json::{Value, json};

fn project(max_rows: u64, max_bytes: usize, timeout: Duration) -> ProjectSource {
    ProjectSource {
        id: 1,
        kind: SourceKind::Postgres,
        connection: Connection::EnvUrl("MIJHAR_TEST_URL".to_owned()),
        db_name: "shop".to_owned(),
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

async fn run_with(
    project: &ProjectSource,
    sql: &str,
    vars: &[Variable<'_>],
    format: Format,
) -> Execution {
    let query = Query { sql, vars, format };
    execute(&Sources::new(), &QueryLimiter::new(4), project, &query).await
}

/// One run after others on the same one-connection pool.
async fn run_in(sources: &Sources, sql: &str) -> Execution {
    let query = Query {
        sql,
        vars: &[],
        format: Format::Json,
    };
    execute(sources, &QueryLimiter::new(1), &roomy(), &query).await
}

async fn run(sql: &str, format: Format) -> Execution {
    run_with(&roomy(), sql, &[], format).await
}

fn body(execution: &Execution) -> String {
    let bytes = execution
        .output
        .as_ref()
        .map(|output| output.chunks.concat())
        .unwrap_or_default();
    String::from_utf8_lossy(&bytes).into_owned()
}

fn json_rows(execution: &Execution) -> Value {
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    // Null on a body that is not JSON, so the caller's assertion reports it.
    serde_json::from_str(&body(execution)).unwrap_or(Value::Null)
}

#[tokio::test]
async fn every_type_end_to_end() {
    let value = json_rows(&run("SELECT * FROM types ORDER BY id", Format::Json).await);
    assert_eq!(
        value["rows"][0],
        json!([
            1,
            -32768,
            -2147483648_i64,
            "9223372036854775807",
            "-1234567890123456.7891",
            0.1,
            3.5,
            true,
            "abc",
            "مرحبا بالعالم",
            "ab ",
            "2024-02-29",
            "2024-05-06T07:08:09.500",
            "2024-05-06T04:08:09Z",
            "07:08:09",
            "1 year 2 mons 3 days 04:05:06.5",
            "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
            "{\"a\": [1, \"ب\"]}",
            "{\"a\": [1, \"ب\"]}",
            "\\x00ff10",
            "{1,NULL,3}",
            "{plain,\"a b\",NULL,\"\"}",
            "happy",
            "10.0.0.1",
            "10.0.0.0/8"
        ])
    );
    // A NULL of every type is a JSON null.
    let nulls = value["rows"][1].as_array().unwrap();
    assert_eq!(nulls[0], 2);
    assert!(nulls[1..].iter().all(Value::is_null), "{nulls:?}");
}

#[tokio::test]
async fn csv_spells_timestamps_as_postgres_does() {
    let sql = "SELECT c_ts, c_tstz, c_date FROM types WHERE id = 1";
    let execution = run(sql, Format::Csv).await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    assert_eq!(
        body(&execution),
        "\u{feff}c_ts,c_tstz,c_date\r\n2024-05-06 07:08:09.500,2024-05-06 04:08:09+00,2024-02-29\r\n"
    );
}

#[tokio::test]
async fn computed_values_have_their_types_too() {
    let sql = "SELECT 1::int8 + 1, 1.50::numeric, 'x'::text, now() > '2020-01-01'::timestamptz, \
               ARRAY['a','b'], '{\"k\": 1}'::jsonb, 1.0::float4 / 3::float4";
    let value = json_rows(&run(sql, Format::Json).await);
    assert_eq!(
        value["rows"][0],
        json!([2, "1.50", "x", true, "{a,b}", "{\"k\": 1}", 0.33333334])
    );
}

fn variable<'a>(
    name: &'a str,
    kind: VarKind,
    multiple: bool,
    values: &'a [String],
) -> Variable<'a> {
    Variable {
        name,
        kind,
        multiple,
        values,
    }
}

fn strings(items: &[&str]) -> Vec<String> {
    items.iter().map(|s| (*s).to_owned()).collect()
}

#[tokio::test]
async fn filters_bind_as_numbered_parameters_of_the_right_type() {
    let ids = strings(&["2", "4"]);
    let from = strings(&["2024-01-01"]);
    let note = strings(&["order 5"]);
    let skipped = strings(&[""]);
    let vars = [
        variable("ids", VarKind::Number, true, &ids),
        variable("from", VarKind::Date, false, &from),
        variable("note", VarKind::Text, false, &note),
        variable("skipped", VarKind::Number, false, &skipped),
    ];
    let sql = "SELECT id FROM orders WHERE id IN ({{ids}}) AND {{from}} < now()::date \
               [[AND id = {{skipped}}]] [[OR note = {{note}}]] ORDER BY id";
    let execution = run_with(&roomy(), sql, &vars, Format::Json).await;
    assert_eq!(
        json_rows(&execution)["rows"],
        json!([[2], [4], [5]]),
        "{}",
        body(&execution)
    );
}

#[tokio::test]
async fn a_date_filter_compares_with_a_date_column() {
    let day = strings(&["2024-02-29"]);
    let vars = [variable("day", VarKind::Date, false, &day)];
    let sql = "SELECT id FROM types WHERE c_date = {{day}}";
    let execution = run_with(&roomy(), sql, &vars, Format::Json).await;
    assert_eq!(json_rows(&execution)["rows"], json!([[1]]));
}

#[tokio::test]
async fn the_guard_runs_before_the_database() {
    for sql in [
        "SELECT pg_sleep(1)",
        "SELECT * FROM other_schema.secret",
        "SELECT * FROM pg_tables",
        "DELETE FROM numbers",
    ] {
        let execution = run(sql, Format::Json).await;
        assert_eq!(execution.status, Status::Blocked, "{sql}");
    }
}

#[tokio::test]
async fn a_table_the_user_may_not_read_is_a_query_error_not_a_panic() {
    let execution = run("SELECT * FROM hidden", Format::Json).await;
    assert_eq!(execution.status, Status::Error);
    assert_eq!(execution.error, Some(EngineError::QueryFailed));
}

#[tokio::test]
async fn rows_stop_at_max_rows_and_the_next_query_still_works() {
    let sources = Sources::new();
    let limiter = QueryLimiter::new(4);
    let tight = project(10, 1 << 20, Duration::from_secs(10));
    let query = Query {
        sql: "SELECT n FROM numbers ORDER BY n",
        vars: &[],
        format: Format::Json,
    };
    let cut = execute(&sources, &limiter, &tight, &query).await;
    assert_eq!(cut.status, Status::Truncated);
    assert_eq!(cut.rows, 10);
    // The cut connection was closed, not returned dirty to the only slot.
    let again = execute(&sources, &limiter, &tight, &query).await;
    assert_eq!(again.status, Status::Truncated);
}

/// The next query comes at once, to a pool of one connection. Whatever the server
/// still answers to the one that was left must not reach it. The server sends these
/// rows in parts that mostly end in the middle of one, and works on every row
/// for a while, so the run waits in the middle of rows too.
#[tokio::test]
async fn a_query_left_at_any_point_spoils_no_other() {
    let sources = Sources::new();
    run_in(&sources, "SELECT 1").await;
    for waits in 0.. {
        // Another text each time: the server is not asked twice to prepare one.
        let sql = format!(
            "SELECT n, REPEAT('x', 10000) AS wide, {waits} AS waits, \
               (SELECT COUNT(*) FROM numbers a, numbers b \
                WHERE a.n <= 200 AND a.n * b.n > numbers.n) AS slow \
             FROM numbers WHERE n <= 10"
        );
        let ended = left_after(waits, run_in(&sources, &sql)).await;
        let next = json_rows(&run_in(&sources, "SELECT 6 * 7 AS answer").await);
        assert_eq!(next["rows"], json!([[42]]), "left after {waits} waits");
        if let Some(run) = ended {
            assert_eq!(json_rows(&run)["rows"][9][0], 10);
            assert!(waits > 5, "the rows came after {waits} waits");
            break;
        }
    }
}

#[tokio::test]
async fn a_slow_query_ends_as_a_timeout() {
    let slow = project(5000, 1 << 20, Duration::from_millis(500));
    let sql = "SELECT sum(a.n * b.n + c.n) FROM numbers a, numbers b, numbers c";
    let started = std::time::Instant::now();
    let execution = run_with(&slow, sql, &[], Format::Json).await;
    assert_eq!(execution.status, Status::Timeout, "{:?}", execution.error);
    assert!(started.elapsed() < Duration::from_secs(5));
}

#[tokio::test]
async fn a_missing_url_variable_is_not_configured() {
    let mut missing = roomy();
    missing.connection = Connection::EnvUrl("MIJHAR_TEST_URL_THAT_IS_NEVER_SET".to_owned());
    let execution = run_with(&missing, "SELECT 1", &[], Format::Json).await;
    assert_eq!(execution.error, Some(EngineError::SourceNotConfigured));
}

#[tokio::test]
async fn a_schema_name_with_quotes_cannot_add_a_statement() {
    // The name only ever reaches the server as a bound value.
    let mut odd = roomy();
    odd.db_name = "x\", \"other_schema".to_owned();
    let execution = run_with(&odd, "SELECT * FROM secret", &[], Format::Json).await;
    assert_ne!(execution.status, Status::Ok);
}

/// `sql` has the number filter `upto`; `upto` empty means the filter is unset.
async fn rows_by(sql: &str, column: &str, value: &str, upto: &str) -> Execution {
    let upto = vec![upto.to_owned()];
    let vars = [Variable {
        name: "upto",
        kind: VarKind::Number,
        multiple: false,
        values: &upto,
    }];
    let query = Query {
        sql,
        vars: &vars,
        format: Format::Json,
    };
    let by = RowsBy { column, value };
    execute_by(
        &Sources::new(),
        &QueryLimiter::new(4),
        &roomy(),
        &query,
        &[by],
    )
    .await
}

#[tokio::test]
async fn the_clicked_value_is_compared_as_text_whatever_the_column_holds() {
    let sql = "SELECT id, customer_id, note FROM orders [[WHERE id <= {{upto}}]] ORDER BY id;";
    // An integer column, with a variable before the wrapper's own marker.
    let value = json_rows(&rows_by(sql, "customer_id", "3", "50").await);
    let ids: Vec<_> = value["rows"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row[0].clone())
        .collect();
    assert_eq!(ids, [json!(2), json!(12), json!(22), json!(32), json!(42)]);
    // A text column, a note with `%`, and values that are not SQL.
    let value = json_rows(&rows_by(sql, "note", "50% off", "").await);
    assert_eq!(value["rows"].as_array().unwrap().len(), 4);
    for hostile in ["x' OR '1'='1", "'; DROP TABLE orders; --", "\\"] {
        let value = json_rows(&rows_by(sql, "note", hostile, "").await);
        assert_eq!(value["rows"], json!([]), "{hostile}");
    }
    // A column the source does not return is the database's error.
    let missing = rows_by(sql, "nope", "1", "").await;
    assert_eq!(missing.error, Some(EngineError::QueryFailed));
    // A line comment on the last line does not swallow the wrapper.
    let commented = "SELECT id FROM orders -- end";
    let value = json_rows(&rows_by(commented, "id", "7", "").await);
    assert_eq!(value["rows"], json!([[7]]));
}

#[tokio::test]
async fn a_date_column_is_clicked_by_its_text() {
    let sql = "SELECT generate_series(1, 3) AS n, DATE '2024-02-29' + generate_series(0, 2) AS day";
    let value = json_rows(&rows_by(sql, "day", "2024-03-01", "").await);
    assert_eq!(value["rows"], json!([[2, "2024-03-01"]]));
}
