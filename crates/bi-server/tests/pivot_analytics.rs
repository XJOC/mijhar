//! Run the ten generated orders from docs/design/pivot-levels.md on both
//! disposable readers with `just --no-dotenv test-db pivot_analytics`.
#![cfg(test)]
#![cfg(feature = "live-db")]

use std::collections::BTreeSet;
use std::time::Duration;

use bi_engine::executor::{Format, Query, Status, execute};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{Connection, ProjectSource, SourceKind, Sources, resolve_env_url};
use bi_engine::template::{VarKind, Variable};
use bi_store::builder::{BuilderDef, generate_pivot_sql};
use bi_store::decimal::Decimal;
use bi_store::json_fields::VisualConfig;
use serde::Deserialize;
use serde_json::json;
use sqlx::mysql::MySqlConnectOptions;
use sqlx::{Connection as _, Executor, MySqlConnection};

#[tokio::test]
async fn pivot_analytics_counts_buyers_and_averages_orders_within_each_scope() {
    seed_orders().await;
    let sources = Sources::new();
    let (mut def, visual) = sales();
    let sql = generate_pivot_sql(&def, &visual).unwrap();
    let full = run(&sources, &sql, &[], 33).await;

    // All channels, shop, web. Buyers A and D cross channels, and A crosses regions.
    assert_eq!(
        full.at(&[]),
        [
            amounts("300", 10, "33.333333", 4),
            amounts("150", 5, "30", 3),
            amounts("150", 5, "37.5", 3),
        ]
    );
    check_west(&full);
    check_central(&full);

    // The scope belongs to the saved question even when the viewer clears cities.
    def.conditions.push(
        serde_json::from_value(json!({
            "column": column("region"), "op": "is", "values": ["الوسطى"]
        }))
        .unwrap(),
    );
    let restricted = generate_pivot_sql(&def, &visual).unwrap();
    let central = run(&sources, &restricted, &[], 20).await;
    check_central(&central);
    assert_eq!(central.at(&[]), full.at(&["الوسطى"]));

    let cities = ["الرياض".to_owned(), "جدة".to_owned()];
    let narrowed = run(&sources, &restricted, &cities, 14).await;
    check_riyadh(&narrowed);
    assert_eq!(narrowed.at(&[]), full.at(&["الوسطى", "الرياض"]));
    assert_eq!(narrowed.at(&["الوسطى"]), narrowed.at(&[]));
}

fn check_riyadh(pivot: &Pivot) {
    assert_eq!(
        pivot.at(&["الوسطى", "الرياض"]),
        [
            amounts("70", 4, "17.5", 2),
            amounts("10", 1, "10", 1),
            amounts("60", 3, "20", 2),
        ]
    );
    assert_eq!(
        pivot.at(&["الوسطى", "الرياض", "الندى"]),
        [
            amounts("50", 3, "16.666667", 2),
            amounts("10", 1, "10", 1),
            amounts("40", 2, "20", 2),
        ]
    );
    assert_eq!(
        pivot.at(&["الوسطى", "الرياض", "الملز"]),
        [amounts("20", 1, "20", 1), None, amounts("20", 1, "20", 1)]
    );
}

fn check_central(pivot: &Pivot) {
    check_riyadh(pivot);
    assert_eq!(
        pivot.at(&["الوسطى"]),
        [
            amounts("70", 7, "11.666667", 3),
            amounts("10", 3, "3.333333", 2),
            amounts("60", 4, "20", 2),
        ]
    );
    // A refund cancels the sale. The web order has neither amount nor buyer.
    let kharj = [
        amounts("0", 3, "0", 1),
        amounts("0", 2, "0", 1),
        Some((None, 1, None, 0)),
    ];
    assert_eq!(pivot.at(&["الوسطى", "الخرج"]), kharj);
    assert_eq!(pivot.at(&["الوسطى", "الخرج", "السوق"]), kharj);
}

fn check_west(pivot: &Pivot) {
    assert_eq!(
        pivot.at(&["الغربية"]),
        [
            amounts("230", 3, "76.666667", 2),
            amounts("140", 2, "70", 2),
            amounts("90", 1, "90", 1),
        ]
    );
    let jeddah = [
        amounts("90", 2, "45", 2),
        amounts("0", 1, "0", 1),
        amounts("90", 1, "90", 1),
    ];
    assert_eq!(pivot.at(&["الغربية", "جدة"]), jeddah);
    assert_eq!(pivot.at(&["الغربية", "جدة", "الصفا"]), jeddah);
    let makkah = [
        amounts("140", 1, "140", 1),
        amounts("140", 1, "140", 1),
        None,
    ];
    assert_eq!(pivot.at(&["الغربية", "مكة"]), makkah);
    assert_eq!(pivot.at(&["الغربية", "مكة", "النور"]), makkah);
}

type Measures = (Option<Decimal>, u8, Option<Decimal>, u8);

fn decimal(value: &str) -> Decimal {
    Decimal::parse(value).unwrap()
}

fn amounts(sales: &str, orders: u8, mean: &str, buyers: u8) -> Option<Measures> {
    Some((Some(decimal(sales)), orders, Some(decimal(mean)), buyers))
}

#[derive(Deserialize)]
struct Pivot {
    columns: [String; 10],
    rows: BTreeSet<Row>,
    truncated: bool,
}

#[derive(Deserialize, PartialEq, Eq, PartialOrd, Ord)]
struct Row {
    level: u8,
    all: u8,
    region: Option<String>,
    city: Option<String>,
    branch: Option<String>,
    channel: Option<String>,
    sales: Option<String>,
    orders: u8,
    mean: Option<String>,
    buyers: u8,
}

impl Pivot {
    // Physical sort order depends on the server's collation.
    fn at(&self, path: &[&str]) -> [Option<Measures>; 3] {
        [None, Some("shop"), Some("web")].map(|channel| {
            let row = self.rows.iter().find(|row| {
                usize::from(row.level) == path.len()
                    && row.region.as_deref() == path.first().copied()
                    && row.city.as_deref() == path.get(1).copied()
                    && row.branch.as_deref() == path.get(2).copied()
                    && row.all == u8::from(channel.is_none())
                    && row.channel.as_deref() == channel
            })?;
            Some((
                row.sales.as_deref().map(decimal),
                row.orders,
                row.mean.as_deref().map(decimal),
                row.buyers,
            ))
        })
    }
}

const DB: &str = "projection_race";
const READER: &str = "MIJHAR_TEST_URL";

async fn run(sources: &Sources, sql: &str, cities: &[String], expected_rows: u64) -> Pivot {
    let project = ProjectSource {
        id: 1,
        kind: SourceKind::MySql,
        connection: Connection::EnvUrl(READER.into()),
        db_name: DB.into(),
        max_connections: 1,
        query_timeout: Duration::from_secs(10),
        limits: Limits {
            max_rows: 33,
            max_bytes: 16 * 1024,
        },
    };
    let query = Query {
        sql,
        vars: &[Variable {
            name: "cities",
            kind: VarKind::Text,
            multiple: true,
            values: cities,
        }],
        format: Format::Json,
    };
    // Run the unmodified template through the production renderer and SQL guard.
    let execution = execute(sources, &QueryLimiter::new(1), &project, &query).await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    assert_eq!(execution.rows, expected_rows);
    let bytes = execution.output.unwrap().chunks.concat();
    let pivot: Pivot = serde_json::from_slice(&bytes).unwrap();
    assert!(!pivot.truncated);
    assert_eq!(pivot.rows.len() as u64, expected_rows);
    assert_eq!(
        pivot.columns.join(","),
        "__level,__all,region,city,branch,channel,sales,orders,mean,buyers"
    );
    pivot
}

fn column(name: &str) -> serde_json::Value {
    json!({"table": "pivot_analytics_orders", "name": name})
}

fn sales() -> (BuilderDef, VisualConfig) {
    let def = json!({
        "version": 1, "table": "pivot_analytics_orders", "joins": [], "computed": [],
        "columns": [], "sort": [], "limit": null,
        "conditions": [{"column": column("city"), "op": "filter", "filter": "cities"}],
        "breakdowns": [
            {"column": column("region"), "as": "region"},
            {"column": column("city"), "as": "city"},
            {"column": column("branch"), "as": "branch"},
            {"column": column("channel"), "as": "channel"}
        ],
        "measures": [
            {"fn": "sum", "column": column("amount"), "as": "sales"},
            {"fn": "count", "as": "orders"},
            {"fn": "avg", "column": column("amount"), "as": "mean"},
            {"fn": "distinct", "column": column("buyer"), "as": "buyers"}
        ]
    });
    let visual = json!({
        "x": "region", "col_col": "channel", "click": "off", "y": ["buyers"],
        "pivot_levels": {
            "children": ["city", "branch"],
            "measures": [
                {"fn": "sum", "as": "sales"}, {"fn": "count", "as": "orders"},
                {"fn": "avg", "as": "mean"}, {"fn": "distinct", "as": "buyers"}
            ]
        }
    });
    (
        serde_json::from_value(def).unwrap(),
        serde_json::from_value(visual).unwrap(),
    )
}

fn local_options(key: &str) -> MySqlConnectOptions {
    let options = resolve_env_url(key)
        .expect("missing live-db fixture")
        .parse::<MySqlConnectOptions>()
        .unwrap_or_else(|_| panic!("invalid live-db fixture"));
    assert!(options.get_host() == "127.0.0.1", "expected local fixture");
    options
}

async fn seed_orders() {
    let writer = local_options("MIJHAR_TEST_DDL_URL");
    assert_eq!(writer.get_port(), local_options(READER).get_port());
    let mut db = MySqlConnection::connect_with(&writer)
        .await
        .unwrap_or_else(|_| panic!("fixture connection failed"));
    let (schema, account): (String, String) =
        sqlx::query_as("SELECT DATABASE(), SUBSTRING_INDEX(CURRENT_USER(), '@', 1)")
            .fetch_one(&mut db)
            .await
            .unwrap();
    assert_eq!(schema, DB);
    assert_eq!(account, "projection_ddl");

    db.execute(
        "CREATE TABLE pivot_analytics_orders (
            region VARCHAR(24) NOT NULL, city VARCHAR(24) NOT NULL,
            branch VARCHAR(24) NOT NULL, channel VARCHAR(8) NOT NULL,
            amount DECIMAL(10, 2), buyer CHAR(1)
         ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
    )
    .await
    .unwrap();
    let inserted = db
        .execute(
            "INSERT INTO pivot_analytics_orders VALUES
                ('الوسطى', 'الرياض', 'الندى', 'shop', 10, 'A'),
                ('الوسطى', 'الرياض', 'الندى', 'web', 15, 'A'),
                ('الوسطى', 'الرياض', 'الندى', 'web', 25, 'B'),
                ('الوسطى', 'الرياض', 'الملز', 'web', 20, 'B'),
                ('الوسطى', 'الخرج', 'السوق', 'shop', 35, 'C'),
                ('الوسطى', 'الخرج', 'السوق', 'shop', -35, 'C'),
                ('الوسطى', 'الخرج', 'السوق', 'web', NULL, NULL),
                ('الغربية', 'جدة', 'الصفا', 'shop', 0, 'A'),
                ('الغربية', 'جدة', 'الصفا', 'web', 90, 'D'),
                ('الغربية', 'مكة', 'النور', 'shop', 140, 'D')",
        )
        .await
        .unwrap();
    assert_eq!(inserted.rows_affected(), 10);
}
