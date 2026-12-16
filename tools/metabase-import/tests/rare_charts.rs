//! A synthetic export moves into a temporary store without a source connection.

mod common;

use std::fs;
use std::path::Path;
use std::process::Command;

use bi_store::json_fields::PivotTotals;
use bi_store::models::ChartType;
use common::questions::Mijhar;
use serde_json::{Value, json};
use sqlx::{Connection, SqliteConnection};

fn card(id: i64, title: &str, display: &str, settings: Value) -> Value {
    json!({
        "id": id, "name": title, "display": display, "database_id": 2, "collection_id": 5,
        "collection": {"name":"Sales"},
        "dataset_query": {"type":"native", "database":2,
            "native":{"query": "SELECT origin, destination, amount FROM sales"}},
        "visualization_settings": settings
    })
}

fn cards() -> Value {
    json!([
        card(
            1,
            "Flow",
            "sankey",
            json!({
            "sankey.source":"origin","sankey.target":"destination","sankey.value":"amount",
            "mijhar.chart_options_omitted":true})
        ),
        card(
            2,
            "Matrix",
            "pivot",
            json!({
            "pivot_table.column_split":{"rows":["destination"],"columns":["origin"],"values":["amount"]},
            "pivot_table.show_column_totals":false})
        ),
        card(
            3,
            "Region",
            "map",
            json!({"map.type":"region","map.region":"saudi_arabia",
            "map.dimension":"origin","map.metric":"amount"})
        ),
        card(
            4,
            "Bridge",
            "waterfall",
            json!({"waterfall.dimension":"destination",
            "waterfall.metric":"amount","waterfall.show_total":false})
        ),
        card(
            5,
            "World",
            "map",
            json!({"map.type":"region","map.region":"world_countries",
            "map.dimension":"origin","map.metric":"amount"})
        ),
        card(
            6,
            "Loose",
            "waterfall",
            json!({"graph.dimensions":["origin"],"graph.metrics":["amount"],
            "waterfall.positive_color":"PRIVATE"})
        ),
        card(
            7,
            "Missing",
            "sankey",
            json!({"sankey.source":"origin","sankey.value":"amount"})
        ),
    ])
}

fn export(dir: &Path, cards: Value) -> std::io::Result<()> {
    let places: Vec<_> = (1..=5)
        .map(|id| {
            json!({
                "card_id": id,"row": id * 4,"col":0,"size_x":12,"size_y":4
            })
        })
        .collect();
    let board = json!({"id":1, "name":"Charts", "collection_id":5,
        "collection":{"name":"Sales"}, "dashcards":places});
    fs::write(dir.join("cards.json"), cards.to_string())?;
    fs::create_dir(dir.join("dashboards"))?;
    fs::write(dir.join("dashboards/1.json"), board.to_string())
}

fn import(db: &Mijhar, dir: &Path, extra: &[&str]) -> common::TestResult<String> {
    common::stdout(
        Command::new(env!("CARGO_BIN_EXE_metabase-import"))
            .arg("--export")
            .arg(dir)
            .arg("--db")
            .arg(&db.db)
            .args(["--map", "2=shop"])
            .args(extra)
            .output(),
    )
}

#[tokio::test]
async fn charts_and_table_fallbacks_survive_import_and_report_omissions() {
    let dir = tempfile::tempdir().unwrap();
    export(dir.path(), cards()).unwrap();
    let db = Mijhar::new().await.unwrap();
    let run = |extra: &[&str]| import(&db, dir.path(), extra).unwrap();

    let preview = run(&[]);
    assert!(db.saved().await.unwrap().is_empty());
    let report = run(&["--apply"]);
    for text in [&preview, &report] {
        for line in [
            "«Flow»: جزء من إعدادات الرسم الإضافية",
            "«World» صارت جدولاً",
            "«Loose» (بلا لوحة): جزء من إعدادات الرسم الإضافية",
            "«Missing» (بلا لوحة) صار جدولاً",
        ] {
            assert!(text.contains(line), "missing {line:?} in {text}");
        }
        assert!(!text.contains("PRIVATE"));
    }
    verify_cards(&db).await.unwrap();
    run(&["--apply"]);
    assert_eq!(db.saved().await.unwrap().len(), 7);
    assert_eq!(db.cards("Charts").await.unwrap().len(), 5);
}

async fn verify_cards(db: &Mijhar) -> common::TestResult<()> {
    let cards = db.cards("Charts").await?;
    for (name, kind, x) in [
        ("Flow", ChartType::Sankey, "origin"),
        ("Matrix", ChartType::Pivot, "destination"),
        ("Region", ChartType::Map, "origin"),
        ("Bridge", ChartType::Waterfall, "destination"),
    ] {
        let saved = &cards[name];
        assert_eq!(saved.chart_type, kind);
        assert_eq!(saved.visual_config.x.as_deref(), Some(x));
        assert_eq!(saved.visual_config.y, ["amount"]);
        assert_eq!(
            saved.sql_query,
            "SELECT origin, destination, amount FROM sales"
        );
    }
    assert_eq!(cards["World"].chart_type, ChartType::Table);
    assert_eq!(
        cards["Flow"].visual_config.target.as_deref(),
        Some("destination")
    );
    assert_eq!(cards["Bridge"].visual_config.end_total, Some(false));
    let pivot = &cards["Matrix"].visual_config;
    assert_eq!(pivot.col_col.as_deref(), Some("origin"));
    assert_eq!(
        pivot.totals,
        Some(PivotTotals {
            rows: false,
            cols: false
        })
    );
    Ok(())
}

const NATIVE_SQL: &str = "SELECT area, shop, AVG(amount) AS avg FROM sales GROUP BY area, shop";

fn pivot_cards() -> Value {
    let pivot = |id, title, value| {
        card(
            id,
            title,
            "pivot",
            json!({
                "pivot_table.column_split":{"rows":["area"],"columns":["shop"],"values":[value]}
            }),
        )
    };
    let translated = |id, title, value, measure: Value| {
        let mut result = pivot(id, title, value);
        result["dataset_query"] = json!({
            "lib/type":"mbql/query", "database":2, "stages":[{
                "lib/type":"mbql.stage/mbql", "source-table":10,
                "fields":[["field",{},1], ["field",{},2], ["field",{},3], ["field",{},4]]
            }, {
                "lib/type":"mbql.stage/mbql",
                "breakout":[["field",{},"area"], ["field",{},"shop"]],
                "aggregation":[measure]
            }]
        });
        result
    };
    let mut native = pivot(5, "Native", "avg");
    native["dataset_query"]["native"]["query"] = json!(NATIVE_SQL);
    json!([
        translated(
            1,
            "Average",
            "avg",
            json!(["avg", {}, ["field", {}, "amount"]])
        ),
        translated(
            2,
            "Customers",
            "count",
            json!(["distinct", {}, ["field", {}, "buyer"]])
        ),
        translated(
            3,
            "Revenue",
            "sum",
            json!(["sum", {}, ["field", {}, "amount"]])
        ),
        translated(4, "Orders", "count", json!(["count", {}])),
        native
    ])
}

fn export_pivots(dir: &Path) -> common::TestResult<()> {
    let fields = [
        (1, "area", "type/Text"),
        (2, "shop", "type/Text"),
        (3, "amount", "type/Integer"),
        (4, "buyer", "type/Integer"),
    ]
    .map(|(id, name, ty)| {
        json!({
            "id":id, "name":name, "table_id":10, "base_type":ty, "table":{"name":"sales"}
        })
    });
    fs::write(dir.join("fields.json"), serde_json::to_vec(&fields)?)?;
    let tables = json!([{"id":10,"name":"sales","db_id":2}]);
    fs::write(dir.join("tables.json"), tables.to_string())?;
    export(dir, pivot_cards())?;
    Ok(())
}

#[tokio::test]
async fn imported_pivots_keep_the_cells_and_additive_totals() -> common::TestResult<()> {
    let dir = tempfile::tempdir()?;
    export_pivots(dir.path())?;
    let db = Mijhar::new().await?;
    let report = import(&db, dir.path(), &["--apply"])?;
    let cards = db.cards("Charts").await?;
    assert_eq!(cards.len(), 5, "{report}");
    let mut data = SqliteConnection::connect("sqlite::memory:").await?;
    sqlx::raw_sql(
        "CREATE TABLE sales(area TEXT, shop TEXT, amount INTEGER, buyer INTEGER);
         INSERT INTO sales VALUES
            ('N','A',10,1), ('N','B',20,1), ('N','B',20,2), ('N','B',20,2);",
    )
    .execute(&mut data)
    .await?;
    let totals: (f64, i64, i64, i64) = sqlx::query_as(
        "SELECT AVG(amount), COUNT(DISTINCT buyer), SUM(amount), COUNT(*) FROM sales",
    )
    .fetch_one(&mut data)
    .await?;
    assert_eq!(totals, (17.5, 2, 70, 4));

    for (title, alias, expected) in [
        ("Average", "avg", [10.0, 20.0]),
        ("Customers", "count", [1.0, 2.0]),
        ("Revenue", "sum", [10.0, 60.0]),
        ("Orders", "count", [1.0, 3.0]),
        ("Native", "avg", [10.0, 20.0]),
    ] {
        let saved = &cards[title];
        assert_eq!(saved.chart_type, ChartType::Pivot);
        assert!(saved.builder.is_none());
        assert_eq!(saved.visual_config.y, [alias]);
        // Only the two shops in the in-memory fixture can be returned.
        let sql = format!(
            "SELECT CAST(`{alias}` AS REAL) FROM ({}) ORDER BY shop",
            saved.sql_query
        );
        let cells: Vec<f64> = sqlx::query_scalar(sqlx::AssertSqlSafe(sql))
            .fetch_all(&mut data)
            .await?;
        assert_eq!(cells, expected, "{title}");
        if title == "Native" {
            assert_eq!(saved.sql_query, NATIVE_SQL);
            assert_eq!(
                saved.visual_config.totals,
                Some(PivotTotals {
                    rows: false,
                    cols: false
                })
            );
        }
        if matches!(title, "Revenue" | "Orders") {
            assert_eq!(saved.visual_config.totals, None, "{title}");
        }
    }
    Ok(())
}

#[tokio::test]
async fn preview_and_apply_report_only_pivots_that_lose_totals() -> common::TestResult<()> {
    let dir = tempfile::tempdir()?;
    export_pivots(dir.path())?;
    let db = Mijhar::new().await?;
    let preview = import(&db, dir.path(), &[])?;
    assert!(db.saved().await?.is_empty());
    let report = import(&db, dir.path(), &["--apply"])?;
    let cards = db.cards("Charts").await?;
    for text in [&preview, &report] {
        assert_eq!(text.matches("جزء من إعدادات الرسم الإضافية").count(), 3);
    }
    for title in ["Average", "Customers", "Native"] {
        let omission = format!("«{title}»: جزء من إعدادات الرسم الإضافية");
        for text in [&preview, &report] {
            assert_eq!(text.matches(&omission).count(), 1, "{title}");
        }
        assert_eq!(
            cards[title].visual_config.totals,
            Some(PivotTotals {
                rows: false,
                cols: false
            }),
            "{title}"
        );
    }
    Ok(())
}
