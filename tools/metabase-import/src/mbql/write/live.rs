//! The translator's SQL on real MySQL 8 and MariaDB 11. `just test-db`
//! starts both and sets MIJHAR_TEST_URL to the read-only user; this test
//! builds its own small database, runs each question through the engine's
//! executor as that user, and compares the rows with numbers worked out by
//! hand from the data below.

use std::time::Duration;

use bi_engine::executor::{Format, Query, Status, execute};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{ProjectSource, SourceKind, Sources};
use serde_json::{Value, json};
use sqlx::{Connection, MySqlConnection};

use super::testing::{card, fld, joined, run_with};

const DB: &str = "mbql_live";

/// Orders 1 to 7 hold: totals 10, 20.5, 5, 100, 7.25, 3 and 1; status paid,
/// paid, void, NULL, paid, open, paid; one customer each (1, 1, 2, NULL, 2,
/// 3 and 4) of which 3 is not in `customers`. Events sit a known number of
/// days from now.
const SETUP: [&str; 12] = [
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
    "GRANT SELECT ON mbql_live.* TO 'reader'@'%'",
    "FLUSH PRIVILEGES",
];

struct Case {
    label: &'static str,
    stages: Vec<Value>,
    others: Vec<Value>,
    rows: Value,
}

fn case(label: &'static str, stage: Value, rows: Value) -> Case {
    Case {
        label,
        stages: vec![stage],
        others: Vec::new(),
        rows,
    }
}

fn count() -> Value {
    json!(["count", {"lib/uuid": "c"}])
}

fn on_orders(filter: Value) -> Value {
    json!({"source-table": 10, "aggregation": [count()], "filters": [filter]})
}

fn by_unit(field: i64, unit: &str) -> Value {
    let mut f = fld(field);
    f[1]["temporal-unit"] = json!(unit);
    f
}

fn project() -> ProjectSource {
    ProjectSource {
        id: 1,
        kind: SourceKind::MySql,
        env_url_key: "MIJHAR_TEST_URL".to_owned(),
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

/// Conditions on the orders, each counting the rows worked out by hand.
fn conditions() -> Vec<Case> {
    let eq = |name: &str, field: i64, values: &[Value]| {
        let mut clause = vec![json!(name), json!({}), fld(field)];
        clause.extend(values.iter().cloned());
        Value::Array(clause)
    };
    let counted = |label, filter, n| case(label, on_orders(filter), json!([[n]]));
    vec![
        counted("= text", eq("=", 3, &[json!("paid")]), 4),
        counted("!= keeps NULL", eq("!=", 3, &[json!("paid")]), 3),
        counted(
            "not-in keeps NULL",
            eq("not-in", 3, &[json!("paid"), json!("void")]),
            2,
        ),
        counted("= boolean", eq("=", 5, &[json!(true)]), 4),
        counted("= enum", eq("=", 9, &[json!("a")]), 3),
        counted("= with a quote", eq("=", 6, &[json!("it's")]), 1),
        counted("= with a backslash", eq("=", 6, &[json!("a\\b")]), 1),
        counted(
            "= with an injection",
            eq("=", 6, &[json!("x' OR '1'='1")]),
            0,
        ),
        counted(
            "= with a question mark and comment",
            eq("=", 6, &[json!("a? -- /* b")]),
            0,
        ),
        counted("whole day =", eq("=", 4, &[json!("2024-01-31")]), 1),
        counted("whole day >", eq(">", 4, &[json!("2024-01-31")]), 5),
        counted("whole day <=", eq("<=", 4, &[json!("2024-01-31")]), 2),
        counted(
            "whole day between",
            eq("between", 4, &[json!("2024-01-31"), json!("2024-02-01")]),
            2,
        ),
        counted("whole day !=", eq("!=", 4, &[json!("2024-01-31")]), 6),
        counted("instant >", eq(">", 4, &[json!("2024-01-31T23:59:59")]), 5),
        counted(
            "date column between",
            eq("between", 7, &[json!("2024-01-16"), json!("2024-02-01")]),
            2,
        ),
        counted(
            "numbers between",
            eq("between", 2, &[json!(5), json!(20.5)]),
            4,
        ),
        counted("is-empty", eq("is-empty", 6, &[]), 3),
        counted("not-empty", eq("not-empty", 6, &[]), 4),
        counted("contains", eq("contains", 6, &[json!("it")]), 1),
        counted(
            "does-not-contain keeps NULL",
            eq("does-not-contain", 6, &[json!("rush")]),
            6,
        ),
        counted(
            "contains case-insensitive",
            json!(["contains", {"case-sensitive": false}, fld(6), "RUSH"]),
            1,
        ),
        counted("starts-with", eq("starts-with", 6, &[json!("gift")]), 1),
        counted("ends-with", eq("ends-with", 6, &[json!("s")]), 1),
        counted(
            "not between",
            json!(["not", {}, eq("between", 2, &[json!(5), json!(20.5)])]),
            3,
        ),
        counted(
            "or",
            json!([
                "or",
                {},
                eq("=", 3, &[json!("void")]),
                eq("is-null", 3, &[])
            ]),
            2,
        ),
    ]
}

/// Groupings and summaries.
fn summaries() -> Vec<Case> {
    let group = |aggregation: Vec<Value>, breakout: Vec<Value>| json!({"source-table": 10, "aggregation": aggregation, "breakout": breakout});
    let sum = |field: i64| json!(["sum", {"lib/uuid": "s"}, fld(field)]);
    vec![
        case(
            "every summary",
            json!({"source-table": 10, "aggregation": [
            sum(2), ["min", {"lib/uuid": "n"}, fld(2)], ["max", {"lib/uuid": "x"}, fld(2)],
            ["distinct", {"lib/uuid": "d"}, fld(8)], count()]}),
            json!([["146.75", "1.00", "100.00", 4, 7]]),
        ),
        case(
            "by month",
            group(vec![count()], vec![by_unit(4, "month")]),
            json!([["2024-01-01", 2], ["2024-02-01", 2], ["2024-03-01", 3]]),
        ),
        case(
            "by quarter",
            group(vec![count()], vec![by_unit(4, "quarter")]),
            json!([["2024-01-01", 7]]),
        ),
        case(
            "by year",
            group(vec![count()], vec![by_unit(4, "year")]),
            json!([["2024-01-01", 7]]),
        ),
        case(
            "by day",
            group(vec![count()], vec![by_unit(7, "day")]),
            json!([
                [null, 3],
                ["2024-01-16", 1],
                ["2024-02-01", 1],
                ["2024-02-11", 1],
                ["2024-03-06", 1]
            ]),
        ),
        case(
            "ordered by a summary",
            json!({"source-table": 10, "aggregation": [sum(2)],
            "breakout": [fld(3)], "order-by": [["desc", {}, ["aggregation", {}, "s"]]]}),
            json!([
                [null, "100.00"],
                ["paid", "38.75"],
                ["void", "5.00"],
                ["open", "3.00"]
            ]),
        ),
    ]
}

/// Calculated columns.
fn calculated() -> Vec<Case> {
    vec![
        case(
            "a calculated column",
            json!({"source-table": 10,
            "expressions": [["case", {"lib/expression-name": "Size"}, [[[">", {}, fld(2), 50], "big"]], "small"]],
            "aggregation": [count()], "breakout": [["expression", {}, "Size"]]}),
            json!([["big", 1], ["small", 6]]),
        ),
        case(
            "arithmetic",
            json!({"source-table": 10,
            "expressions": [["*", {"lib/expression-name": "Double"}, fld(2), 2]],
            "aggregation": [["sum", {"lib/uuid": "s"}, ["expression", {}, "Double"]]]}),
            json!([["293.50"]]),
        ),
    ]
}

/// Joins, foreign keys and nested questions.
fn joins() -> Vec<Case> {
    let join = |alias: &str, table: i64, left: Value, right: Value, strategy: &str| {
        json!({"alias": alias, "strategy": strategy, "fields": "all",
               "conditions": [["=", {}, left, right]],
               "stages": [{"lib/type": "mbql.stage/mbql", "source-table": table}]})
    };
    let mut name = fld(21);
    name[1]["source-field"] = json!(8);
    let mut region = fld(22);
    region[1]["source-field"] = json!(8);
    vec![
        case(
            "left join",
            json!({"source-table": 10, "aggregation": [count()],
            "joins": [join("C", 11, fld(8), joined(20, "C"), "left-join")],
            "breakout": [joined(22, "C")]}),
            json!([[null, 3], ["north", 2], ["south", 2]]),
        ),
        case(
            "inner join",
            json!({"source-table": 10,
            "joins": [join("I", 12, fld(1), joined(30, "I"), "inner-join")],
            "aggregation": [["sum", {"lib/uuid": "s"}, joined(31, "I")]], "breakout": [fld(3)]}),
            json!([["paid", "10"]]),
        ),
        case(
            "implicit join",
            json!({"source-table": 10, "aggregation": [count()], "breakout": [name]}),
            json!([[null, 2], ["Ali", 2], ["Omar", 1], ["Sara", 2]]),
        ),
        case(
            "implicit join filter",
            on_orders(json!(["=", {}, region, "north"])),
            json!([[2]]),
        ),
    ]
}

/// Questions built on other questions, and a second stage.
fn nested() -> Vec<Case> {
    let by_status = card(
        1,
        vec![json!({"source-table": 10, "aggregation": [count()], "breakout": [fld(3)]})],
    );
    let by_name = |n: &str| json!(["field", {"base-type": "type/Integer"}, n]);
    vec![
        Case {
            label: "a question on a question",
            stages: vec![json!({"source-card": 1, "filters": [[">", {}, by_name("count"), 1]]})],
            others: vec![by_status],
            rows: json!([["paid", 4]]),
        },
        Case {
            label: "a second stage",
            stages: vec![
                json!({"source-table": 10, "aggregation": [count()], "breakout": [fld(3)]}),
                json!({"filters": [[">", {}, by_name("count"), 1]], "aggregation": [count()]}),
            ],
            others: Vec::new(),
            rows: json!([[1]]),
        },
    ]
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
    calendar(&mut conn).await;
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
        let (expected,): (i64,) = sqlx::query_as(sqlx::AssertSqlSafe(format!(
            "SELECT COUNT(*) FROM mbql_live.events WHERE {test}"
        )))
        .fetch_one(&mut *conn)
        .await
        .unwrap();
        let case = case("", stage, json!([[expected]]));
        assert_eq!(rows_of(&case).await, case.rows, "{label}");
    }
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
    setup(&url).await;
    let all = conditions()
        .into_iter()
        .chain(summaries())
        .chain(calculated())
        .chain(joins())
        .chain(nested());
    for case in all {
        assert_eq!(rows_of(&case).await, case.rows, "{}", case.label);
    }
    periods(&url).await;
    years(&url).await;
}
