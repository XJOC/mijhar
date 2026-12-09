//! The translator's SQL on real MySQL 8 and MariaDB 11. `just test-db`
//! starts both and sets MIJHAR_TEST_URL to the read-only user; this test
//! builds its own small database, runs each question through the engine's
//! executor as that user, and compares the rows with numbers worked out by
//! hand from the data below.

use std::time::Duration;

use bi_engine::executor::{Format, Query, Status, execute};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{Connection as Link, ProjectSource, SourceKind, Sources};
use serde_json::{Value, json};
use sqlx::{Connection, MySqlConnection};

mod builder_cases;
mod cases;
mod filters;
mod nested;

use self::cases::{Case, calculated, case, conditions, count, joins, json_keys, summaries};
use self::nested::nested;
use super::testing::{fld, run_with};

const DB: &str = "mbql_live";

/// Orders 1 to 7 hold: totals 10, 20.5, 5, 100, 7.25, 3 and 1; status paid,
/// paid, void, NULL, paid, open, paid; one customer each (1, 1, 2, NULL, 2,
/// 3 and 4) of which 3 is not in `customers`. Events sit a known number of
/// days from now.
const SETUP: [&str; 14] = [
    "DROP DATABASE IF EXISTS mbql_live",
    "CREATE DATABASE mbql_live CHARACTER SET utf8mb4",
    "CREATE TABLE mbql_live.orders (id INT PRIMARY KEY, total DECIMAL(10,2), status VARCHAR(20) NULL,
       created_at DATETIME, paid TINYINT(1), note VARCHAR(40) NULL, shipped_on DATE NULL,
       customer_id INT NULL, kind ENUM('a','b') NULL)",
    "INSERT INTO mbql_live.orders VALUES
       (1, 10.00, 'paid', '2024-01-15 10:00:00', 1, NULL, '2024-01-16', 1, 'a'),
       (2, 20.50, 'paid', '2024-01-31 23:59:59', 1, 'rush', '2024-02-01', 1, 'b'),
       (3, 5.00, 'void', '2024-02-01 00:00:00', 0, '', NULL, 2, NULL),
       (4, 100.00, NULL, '2024-02-10 12:00:00', 0, 'gift 50%', '2024-02-11', NULL, 'a'),
       (5, 7.25, 'paid', '2024-03-05 08:30:00', 1, 'it''s', '2024-03-06', 2, 'a'),
       (6, 3.00, 'open', '2024-03-20 09:00:00', 0, NULL, NULL, 3, NULL),
       (7, 1.00, 'paid', '2024-03-21 00:00:00', 1, 'a\\\\b', NULL, 4, NULL)",
    "CREATE TABLE mbql_live.customers (id BIGINT PRIMARY KEY, name VARCHAR(40), region VARCHAR(20) NULL,
       joined_on DATE)",
    "INSERT INTO mbql_live.customers VALUES (1, 'Ali', 'north', '2023-05-01'),
       (2, 'Sara', 'south', '2023-06-01'), (4, 'Omar', NULL, '2023-07-01')",
    "CREATE TABLE mbql_live.`order items` (order_id INT, qty INT, sku VARCHAR(10))",
    "INSERT INTO mbql_live.`order items` VALUES (1, 2, 'x'), (1, 3, 'y'), (2, 1, 'x'), (5, 4, 'z')",
    "CREATE TABLE mbql_live.events (id INT PRIMARY KEY, happened_at DATETIME)",
    "INSERT INTO mbql_live.events VALUES
       (1, NOW()), (2, NOW() - INTERVAL 1 DAY), (3, NOW() - INTERVAL 5 DAY),
       (4, NOW() - INTERVAL 40 DAY), (5, NOW() - INTERVAL 100 DAY),
       (6, NOW() - INTERVAL 400 DAY), (7, NOW() - INTERVAL 800 DAY),
       (8, NOW() + INTERVAL 2 DAY)",
    "CREATE TABLE mbql_live.docs (id INT PRIMARY KEY, doc JSON)",
    "INSERT INTO mbql_live.docs VALUES
       (1, '{\"a\": \"x\", \"b\": {\"c\": \"deep\"}}'),
       (2, '{\"a\": \"y\", \"b\": {\"c\": \"deep\"}}'),
       (3, '{\"a\": \"x\", \"b\": {\"c\": \"other\"}}')",
    "GRANT SELECT ON mbql_live.* TO 'reader'@'%'",
    "FLUSH PRIVILEGES",
];

pub(super) fn project() -> ProjectSource {
    ProjectSource {
        id: 1,
        kind: SourceKind::MySql,
        connection: Link::EnvUrl("MIJHAR_TEST_URL".to_owned()),
        db_name: DB.to_owned(),
        max_connections: 1,
        limits: Limits {
            max_rows: 5000,
            max_bytes: 1 << 20,
        },
        query_timeout: Duration::from_secs(10),
    }
}

async fn setup(url: &str) {
    // The seeded reader user may only read; the owner of the container is root.
    let root = url.replace("reader:reader@", "root:root@");
    let mut conn = MySqlConnection::connect(&root).await.unwrap();
    for statement in SETUP {
        sqlx::query(statement).execute(&mut conn).await.unwrap();
    }
}

async fn rows_of(case: &Case) -> Value {
    let translated = run_with(case.stages.clone(), case.others.clone())
        .unwrap_or_else(|e| panic!("{}: refused: {e}", case.label));
    let query = Query {
        sql: &translated.sql,
        vars: &[],
        format: Format::Json,
    };
    let execution = execute(&Sources::new(), &QueryLimiter::new(4), &project(), &query).await;
    assert_eq!(
        execution.status,
        Status::Ok,
        "{}: {:?}\n{}",
        case.label,
        execution.error,
        translated.sql
    );
    let bytes = execution
        .output
        .map(|o| o.chunks.concat())
        .unwrap_or_default();
    let body: Value = serde_json::from_slice(&bytes).unwrap();
    body["rows"].clone()
}

/// Periods around now, checked against a different way of counting them.
async fn periods(url: &str) {
    let mut conn = MySqlConnection::connect(&url.replace("reader:reader@", "root:root@"))
        .await
        .unwrap();
    let interval = |n: i64, unit: &str, current: bool| {
        let include = json!({"include-current": current});
        json!({"source-table": 13, "aggregation": [count()],
               "filters": [["time-interval", include, fld(40), n, unit]]})
    };
    let counts = [
        ("last 30 days", interval(-30, "day", false), "2"),
        ("last 30 days and today", interval(-30, "day", true), "3"),
        ("next 3 days", interval(3, "day", false), "1"),
    ];
    for (label, stage, expected) in counts {
        let case = case("", stage, json!([[expected.parse::<i64>().unwrap()]]));
        let got = rows_of(&case).await;
        assert_eq!(got, case.rows, "{label}");
    }
    let relative = |n: i64, unit: &str, offset: i64, offset_unit: &str| {
        json!({"source-table": 13, "aggregation": [count()],
               "filters": [["relative-time-interval", {}, fld(40), n, unit, offset, offset_unit]]})
    };
    let by_days = [
        (
            "40 days ago, a window of 10 days",
            relative(-10, "day", -30, "day"),
            1,
        ),
        (
            "today and 2 days ahead, moved back a day",
            relative(3, "day", -1, "day"),
            2,
        ),
        (
            "2 days ahead, moved forward a day",
            relative(3, "day", 1, "day"),
            1,
        ),
        (
            "moved past the only future event",
            relative(3, "day", 3, "day"),
            0,
        ),
    ];
    for (label, stage, expected) in by_days {
        let case = case("", stage, json!([[expected]]));
        assert_eq!(rows_of(&case).await, case.rows, "{label}");
    }
    calendar(&mut conn).await;
    offsets(&mut conn).await;
}

/// The same periods counted by calendar arithmetic instead of dates.
async fn calendar(conn: &mut MySqlConnection) {
    let calendar = [
        (
            "current month",
            json!("current"),
            "month",
            "YEAR(happened_at) * 12 + MONTH(happened_at) = YEAR(CURDATE()) * 12 + MONTH(CURDATE())",
        ),
        (
            "last month",
            json!(-1),
            "month",
            "YEAR(happened_at) * 12 + MONTH(happened_at) = YEAR(CURDATE()) * 12 + MONTH(CURDATE()) - 1",
        ),
        (
            "current quarter",
            json!("current"),
            "quarter",
            "YEAR(happened_at) * 4 + QUARTER(happened_at) = YEAR(CURDATE()) * 4 + QUARTER(CURDATE())",
        ),
        (
            "last 2 quarters",
            json!(-2),
            "quarter",
            "YEAR(happened_at) * 4 + QUARTER(happened_at) BETWEEN YEAR(CURDATE()) * 4 + QUARTER(CURDATE()) - 2 AND YEAR(CURDATE()) * 4 + QUARTER(CURDATE()) - 1",
        ),
        (
            "current year",
            json!("current"),
            "year",
            "YEAR(happened_at) = YEAR(CURDATE())",
        ),
        (
            "last year",
            json!(-1),
            "year",
            "YEAR(happened_at) = YEAR(CURDATE()) - 1",
        ),
        (
            "next year",
            json!(1),
            "year",
            "YEAR(happened_at) = YEAR(CURDATE()) + 1",
        ),
    ];
    for (label, amount, unit, test) in calendar {
        let stage = json!({"source-table": 13, "aggregation": [count()],
            "filters": [["time-interval", {}, fld(40), amount, unit]]});
        counted_by_sql(conn, label, stage, test).await;
    }
}

/// The same periods reached by an offset instead of the amount.
async fn offsets(conn: &mut MySqlConnection) {
    let moved = [
        (
            "last month moved forward a month",
            json!([
                "relative-time-interval",
                {},
                fld(40),
                -1,
                "month",
                1,
                "month"
            ]),
            "YEAR(happened_at) * 12 + MONTH(happened_at) = YEAR(CURDATE()) * 12 + MONTH(CURDATE())",
        ),
        (
            "next year moved back 2 years",
            json!(["relative-time-interval", {}, fld(40), 1, "year", -2, "year"]),
            "YEAR(happened_at) = YEAR(CURDATE()) - 1",
        ),
        (
            "last 2 quarters moved forward a quarter",
            json!([
                "relative-time-interval",
                {},
                fld(40),
                -2,
                "quarter",
                1,
                "quarter"
            ]),
            "YEAR(happened_at) * 4 + QUARTER(happened_at) BETWEEN YEAR(CURDATE()) * 4 + QUARTER(CURDATE()) - 1 AND YEAR(CURDATE()) * 4 + QUARTER(CURDATE())",
        ),
    ];
    for (label, filter, test) in moved {
        let stage = json!({"source-table": 13, "aggregation": [count()], "filters": [filter]});
        counted_by_sql(conn, label, stage, test).await;
    }
}

/// The rows a question counts, against a count of the same rows by SQL
/// written by hand.
async fn counted_by_sql(conn: &mut MySqlConnection, label: &str, stage: Value, test: &str) {
    let (expected,): (i64,) = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT COUNT(*) FROM mbql_live.events WHERE {test}"
    )))
    .fetch_one(conn)
    .await
    .unwrap();
    let case = case("", stage, json!([[expected]]));
    assert_eq!(rows_of(&case).await, case.rows, "{label}");
}

/// Whole years from each order to now, counted by comparing the dates.
async fn years(url: &str) {
    let mut conn = MySqlConnection::connect(&url.replace("reader:reader@", "root:root@"))
        .await
        .unwrap();
    let (expected,): (String,) = sqlx::query_as(
        "SELECT CAST(SUM(YEAR(NOW()) - YEAR(created_at)
           - (DATE_FORMAT(NOW(), '%m%d%H%i%s') < DATE_FORMAT(created_at, '%m%d%H%i%s'))) AS CHAR)
         FROM mbql_live.orders",
    )
    .fetch_one(&mut conn)
    .await
    .unwrap();
    let stage = json!({"source-table": 10,
        "expressions": [["datetime-diff", {"lib/expression-name": "Age"}, fld(4), ["now", {}], "year"]],
        "aggregation": [["sum", {"lib/uuid": "s"}, ["expression", {}, "Age"]]]});
    let case = case("", stage, json!([[expected]]));
    assert_eq!(rows_of(&case).await, case.rows, "datetime-diff in years");
}

#[tokio::test]
async fn generated_sql_returns_the_numbers_worked_out_by_hand() {
    let url = std::env::var("MIJHAR_TEST_URL").unwrap();
    // `scripts/test-db.sh` runs the same cargo arguments a third time against
    // PostgreSQL, which this MySQL SQL is not written for.
    if !url.starts_with("mysql://") {
        return;
    }
    setup(&url).await;
    let all = conditions()
        .into_iter()
        .chain(summaries())
        .chain(calculated())
        .chain(joins())
        .chain(json_keys())
        .chain(nested());
    for case in all {
        assert_eq!(rows_of(&case).await, case.rows, "{}", case.label);
    }
    periods(&url).await;
    years(&url).await;
    filters::run().await;
}
