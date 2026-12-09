//! The builder's shared cases on a real server. Every case's SQL runs with
//! its filters empty and filled; and where a Metabase question stands beside
//! the case, the translator's SQL and the case's SQL must return the same
//! rows. `MIJHAR_TEST_URL` names the server, as for the other live tests. The
//! data below sits on days and months that move with today's date, so the
//! periods the cases name have rows on both sides of each edge.

use std::time::Duration;

use bi_engine::executor::{Format, Query, Status, execute};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{Connection as Link, ProjectSource, SourceKind, Sources};
use bi_store::builder::{BuilderDef, ColumnRef, SortKey};
use serde_json::Value;
use sqlx::{Connection, MySqlConnection};

use super::super::definition::cases_fixtures::{
    Case, Given, case_filters, cases, entries, translate, translated_filters,
};

const DB: &str = "builder_cases";

/// Each row of `orders` sits at one of these times: on the edge of a day, a
/// month, a quarter and a year, one second either side, and on days the
/// cases name outright. The last is NULL.
const WHEN: [&str; 46] = [
    "NOW()",
    "CURDATE()",
    "CURDATE() - INTERVAL 1 SECOND",
    "CURDATE() + INTERVAL 1 DAY",
    "CURDATE() - INTERVAL 1 DAY",
    "CURDATE() - INTERVAL 6 DAY",
    "CURDATE() - INTERVAL 7 DAY",
    "CURDATE() - INTERVAL 30 DAY",
    "CURDATE() - INTERVAL 31 DAY",
    "MONTH_START",
    "MONTH_START - INTERVAL 1 SECOND",
    "MONTH_START - INTERVAL 1 MONTH",
    "MONTH_START - INTERVAL 2 MONTH",
    "MONTH_START - INTERVAL 3 MONTH",
    "MONTH_START - INTERVAL 11 MONTH",
    "MONTH_START - INTERVAL 12 MONTH",
    "MONTH_START + INTERVAL 1 MONTH",
    "QUARTER_START",
    "QUARTER_START - INTERVAL 1 SECOND",
    "QUARTER_START - INTERVAL 1 QUARTER",
    "QUARTER_START - INTERVAL 2 QUARTER",
    "QUARTER_START - INTERVAL 4 QUARTER",
    "QUARTER_START - INTERVAL 5 QUARTER",
    "YEAR_START",
    "YEAR_START - INTERVAL 1 SECOND",
    "YEAR_START - INTERVAL 1 YEAR",
    "YEAR_START - INTERVAL 2 YEAR",
    "YEAR_START - INTERVAL 3 YEAR",
    "YEAR_START + INTERVAL 1 YEAR",
    "'2024-03-05 00:00:00'",
    "'2024-03-05 23:59:59'",
    "'2024-03-04 23:59:59'",
    "'2024-03-06 00:00:00'",
    "'2024-01-01 00:00:00'",
    "'2024-01-31 23:59:59'",
    "'2024-02-01 00:00:00'",
    "'2024-02-15 10:30:00'",
    "'2024-03-31 23:59:59'",
    "'2024-04-01 00:00:00'",
    "'2023-12-31 23:59:59'",
    "'2024-02-29 12:00:00'",
    "'2024-12-31 23:59:59'",
    "'2025-01-01 00:00:00'",
    "'2025-06-15 08:00:00'",
    "'2022-07-04 16:45:00'",
    "NULL",
];

const STATUS: [&str; 15] = [
    "'completed'",
    "'a'",
    "'b'",
    "'c'",
    "'void'",
    "'pending'",
    "'PENDING'",
    "'it''s'",
    "'o''k'",
    "'مكتمل 50%'",
    "''",
    "NULL",
    "'open'",
    "'completed'",
    "'x'",
];

/// The first totals are the ones the cases name; a NULL, a negative and a
/// zero are among them.
const TOTALS: [&str; 12] = [
    "5", "1", "2.5", "-3", "10", "10.5", "0", "-1", "NULL", "150", "7.25", "3",
];

fn at(expression: &str) -> String {
    let month = "CAST(DATE_FORMAT(CURDATE(), '%Y-%m-01') AS DATE)";
    let quarter = "MAKEDATE(YEAR(CURDATE()), 1) + INTERVAL (QUARTER(CURDATE()) - 1) QUARTER";
    expression
        .replace("MONTH_START", month)
        .replace("QUARTER_START", quarter)
        .replace("YEAR_START", "MAKEDATE(YEAR(CURDATE()), 1)")
}

fn orders_rows() -> String {
    let rows: Vec<String> = WHEN
        .iter()
        .enumerate()
        .map(|(i, when)| {
            let customer = ["1", "2", "3", "NULL", "4", "99"][i % 6];
            let total = TOTALS
                .get(i)
                .map_or_else(|| format!("{}.{}", 20 + i, i % 10), |t| (*t).to_owned());
            format!(
                "({}, {customer}, {}, {total}, 1.00, {})",
                i + 1,
                STATUS[i % STATUS.len()],
                at(when)
            )
        })
        .collect();
    rows.join(",\n")
}

async fn setup(url: &str) {
    let root = url.replace("reader:reader@", "root:root@");
    let mut conn = MySqlConnection::connect(&root).await.unwrap();
    let statements = [
        format!("DROP DATABASE IF EXISTS {DB}"),
        format!("CREATE DATABASE {DB} CHARACTER SET utf8mb4"),
        format!(
            "CREATE TABLE {DB}.customers (id BIGINT PRIMARY KEY, city VARCHAR(40) NULL)"
        ),
        format!(
            "INSERT INTO {DB}.customers VALUES (1, 'Riyadh'), (2, 'Jeddah'), (3, NULL), (4, 'Riyadh')"
        ),
        format!(
            "CREATE TABLE {DB}.orders (id INT PRIMARY KEY, customer_id INT NULL, status VARCHAR(30) NULL,
               total DECIMAL(10,2) NULL, discount DECIMAL(10,2) NULL, created_at DATETIME NULL)"
        ),
        format!("INSERT INTO {DB}.orders VALUES\n{}", orders_rows()),
        format!("CREATE TABLE {DB}.order_items (customer_id INT NULL, sku VARCHAR(10) NULL)"),
        format!(
            "INSERT INTO {DB}.order_items VALUES (1, 'x'), (1, 'y'), (2, 'x'), (4, 'z'),
               (NULL, 'x'), (99, 'x'), (2, 'x')"
        ),
        format!("CREATE TABLE {DB}.`order items` (id INT, qty INT)"),
        format!("INSERT INTO {DB}.`order items` VALUES (1, 2), (2, NULL), (3, 5)"),
        format!("CREATE TABLE {DB}.`طلبات` (id INT)"),
        format!("INSERT INTO {DB}.`طلبات` VALUES (1), (2), (3)"),
        "CREATE USER IF NOT EXISTS 'reader'@'%' IDENTIFIED BY 'reader'".to_owned(),
        format!("GRANT SELECT ON {DB}.* TO 'reader'@'%'"),
        "FLUSH PRIVILEGES".to_owned(),
    ];
    for statement in statements {
        sqlx::query(sqlx::AssertSqlSafe(statement))
            .execute(&mut conn)
            .await
            .unwrap();
    }
}

fn project() -> ProjectSource {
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

async fn rows_of(sql: &str, given: &[Given], what: &str) -> Vec<Value> {
    let variables: Vec<_> = given.iter().map(Given::variable).collect();
    let query = Query {
        sql,
        vars: &variables,
        format: Format::Json,
    };
    let execution = execute(&Sources::new(), &QueryLimiter::new(4), &project(), &query).await;
    assert_eq!(
        execution.status,
        Status::Ok,
        "{what}: {:?}\n{sql}",
        execution.error
    );
    let bytes = execution
        .output
        .map(|o| o.chunks.concat())
        .unwrap_or_default();
    let body: Value = serde_json::from_slice(&bytes).unwrap();
    body["rows"].as_array().cloned().unwrap_or_default()
}

/// The places in a result row that the definition sorts by.
fn sort_places(def: &BuilderDef) -> Vec<usize> {
    def.sort
        .iter()
        .filter_map(|sort| match &sort.by {
            SortKey::Result(by) => def
                .breakdowns
                .iter()
                .position(|b| b.alias == by.result)
                .or_else(|| {
                    let at = def.measures.iter().position(|m| m.alias == by.result)?;
                    Some(def.breakdowns.len() + at)
                }),
            SortKey::Column(column) => def.columns.iter().position(|c| c == column),
        })
        .collect()
}

fn shown(rows: &[Value]) -> Vec<String> {
    rows.iter().map(Value::to_string).collect()
}

/// The same rows, whatever order they came in; and where the case sorts,
/// the same order on the columns it sorts by (the rest of a tied row may
/// come in either order).
fn assert_same(case: &Case, theirs: &[Value], ours: &[Value], what: &str) {
    let (mut a, mut b) = (shown(theirs), shown(ours));
    a.sort();
    b.sort();
    assert_eq!(a, b, "{what}: {}", case.name);
    let places = sort_places(&case.def);
    let key = |row: &Value| -> Vec<Value> {
        places
            .iter()
            .map(|&i| row.get(i).cloned().unwrap_or(Value::Null))
            .collect()
    };
    let (ka, kb): (Vec<_>, Vec<_>) = (
        theirs.iter().map(key).collect(),
        ours.iter().map(key).collect(),
    );
    assert_eq!(ka, kb, "{what}: order of {}", case.name);
}

#[tokio::test]
async fn the_cases_run_and_the_translated_questions_return_the_same_rows() {
    let url = std::env::var("MIJHAR_TEST_URL").unwrap();
    setup(&url).await;
    let cases = cases();
    let entries = entries();
    let mut compared = 0;
    let mut empty = Vec::new();
    for case in &cases {
        let entry = entries.iter().find(|e| e.case == case.name);
        let fill = entry.and_then(|e| e.fill.as_deref());
        for filled in [false, true] {
            let what = if filled { "filled" } else { "empty" };
            let case_given = case_filters(case, filled.then(|| fill.unwrap_or(&[])));
            let theirs = rows_of(&case.sql, &case_given, what).await;
            let Some(entry) = entry else { continue };
            let translated = translate(entry);
            let wanted = entry.fill_translated.as_deref().or(fill);
            let given = translated_filters(&translated, filled.then(|| wanted.unwrap_or(&[])));
            let ours = rows_of(&translated.sql, &given, what).await;
            assert_same(case, &theirs, &ours, what);
            compared += 1;
            if ours.is_empty() {
                empty.push(format!("{} ({what})", case.name));
            }
        }
    }
    // Every question, empty and filled, and none of them on no rows at all:
    // two empty results would agree whatever the SQL said.
    assert_eq!(compared, 142);
    assert!(empty.is_empty(), "runs with no rows: {empty:?}");
}

#[test]
fn the_sort_places_follow_the_result_columns_and_the_listed_columns() {
    let cases = cases();
    let find = |name: &str| cases.iter().find(|c| c.name == name).unwrap();
    let grouped = find("two breakdowns and two measures keep one item per line");
    assert_eq!(sort_places(&grouped.def), [2, 0]);
    let rows = find("rows with chosen columns, a sort and a limit");
    assert_eq!(sort_places(&rows.def), [1]);
    let computed = find("rows with a joined column and a computed column");
    assert!(matches!(
        computed.def.sort[0].by,
        SortKey::Column(ColumnRef::Computed(_))
    ));
    assert_eq!(sort_places(&computed.def), [1]);
}
