//! A synthetic export moves into a temporary store without a source connection.

mod common;

use std::fs;
use std::path::Path;
use std::process::Command;

use bi_store::json_fields::PivotTotals;
use bi_store::models::ChartType;
use common::questions::Mijhar;
use serde_json::{Value, json};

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

fn export(dir: &Path) -> std::io::Result<()> {
    let places: Vec<_> = (1..=5)
        .map(|id| {
            json!({
                "card_id": id,"row": id * 4,"col":0,"size_x":12,"size_y":4
            })
        })
        .collect();
    let board = json!({"id":1, "name":"Charts", "collection_id":5,
        "collection":{"name":"Sales"}, "dashcards":places});
    fs::write(dir.join("cards.json"), cards().to_string())?;
    fs::create_dir(dir.join("dashboards"))?;
    fs::write(dir.join("dashboards/1.json"), board.to_string())
}

#[tokio::test]
async fn charts_and_table_fallbacks_survive_import_and_report_omissions() {
    let dir = tempfile::tempdir().unwrap();
    export(dir.path()).unwrap();
    let db = Mijhar::new().await.unwrap();
    let run = |extra: &[&str]| {
        common::stdout(
            Command::new(env!("CARGO_BIN_EXE_metabase-import"))
                .arg("--export")
                .arg(dir.path())
                .arg("--db")
                .arg(&db.db)
                .args(["--map", "2=shop"])
                .args(extra)
                .output(),
        )
        .unwrap()
    };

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
            rows: true,
            cols: false
        })
    );
    Ok(())
}
