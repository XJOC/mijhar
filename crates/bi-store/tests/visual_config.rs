//! `VisualConfig` as the JSON column stores it: cards saved before the newer
//! settings read as they were, and the settings round-trip as written.

mod common;

use bi_store::json_fields::{Better, Click, Goal, KpiMode, Range, VisualConfig};
use bi_store::models::ChartType;
use bi_store::repos::widgets::{self, WidgetInput};
use serde_json::json;
use sqlx::SqlitePool;

fn parse(text: &str) -> Result<VisualConfig, serde_json::Error> {
    serde_json::from_str(text)
}

#[test]
fn a_config_saved_before_the_settings_reads_with_none_of_them_and_writes_back_unchanged() {
    for text in [
        r#"{"x":null,"y":[],"money":[]}"#,
        r#"{"x":"day","y":["total"],"money":["total"]}"#,
    ] {
        let config = parse(text).unwrap();
        assert_eq!(config.kpi_mode, None);
        assert_eq!(config.better, None);
        assert_eq!(config.goal, None);
        assert_eq!(config.range, None);
        assert_eq!(config.lines, None);
        assert_eq!(config.second_axis, None);
        assert_eq!(config.click, None);
        assert_eq!(serde_json::to_string(&config).unwrap(), text);
    }
    let older = parse(r#"{"x":"city","y":["total"]}"#).unwrap();
    assert!(older.money.is_empty());
}

#[test]
fn every_setting_reads_and_writes_in_the_shape_the_api_names() {
    let text = json!({
        "x": "day", "y": ["total", "rate"], "money": [],
        "kpi_mode": "series", "better": "down",
        "goal": { "value": "500000" },
        "range": { "min": "0", "max": "100", "cuts": ["60", "80"] },
        "lines": ["rate"], "second_axis": false, "click": "off"
    });
    let config: VisualConfig = serde_json::from_value(text.clone()).unwrap();
    assert_eq!(config.kpi_mode, Some(KpiMode::Series));
    assert_eq!(config.better, Some(Better::Down));
    assert_eq!(
        config.goal,
        Some(Goal::Value {
            value: "500000".to_owned()
        })
    );
    let range = Range {
        min: "0".to_owned(),
        max: "100".to_owned(),
        cuts: vec!["60".to_owned(), "80".to_owned()],
    };
    assert_eq!(config.range, Some(range));
    assert_eq!(config.lines, Some(vec!["rate".to_owned()]));
    assert_eq!(config.second_axis, Some(false));
    assert_eq!(config.click, Some(Click::Off));
    assert_eq!(serde_json::to_value(&config).unwrap(), text);

    let by_column = parse(r#"{"x":null,"y":[],"goal":{"column":"monthly_target"}}"#).unwrap();
    assert_eq!(
        by_column.goal,
        Some(Goal::Column {
            column: "monthly_target".to_owned()
        })
    );
}

#[test]
fn a_setting_that_does_not_match_its_shape_is_an_error() {
    let bad = [
        r#"{"x":null,"y":[],"colour":"red"}"#,
        r#"{"x":null,"y":[],"kpi_mode":"daily"}"#,
        r#"{"x":null,"y":[],"better":"sideways"}"#,
        r#"{"x":null,"y":[],"goal":{"value":"5","column":"c"}}"#,
        r#"{"x":null,"y":[],"goal":{}}"#,
        r#"{"x":null,"y":[],"goal":{"value":5}}"#,
        r#"{"x":null,"y":[],"goal":{"value":"5","unit":"sar"}}"#,
        r#"{"x":null,"y":[],"range":{"min":"0","max":"1"}}"#,
        r#"{"x":null,"y":[],"range":{"min":"0","max":"1","cuts":[],"mid":"0"}}"#,
        r#"{"x":null,"y":[],"lines":"rate"}"#,
        r#"{"x":null,"y":[],"second_axis":"yes"}"#,
        r#"{"x":null,"y":[],"click":"on"}"#,
        r#"{"x":null,"y":[],"click":false}"#,
    ];
    for text in bad {
        assert!(parse(text).is_err(), "{text}");
    }
}

async fn place(pool: &SqlitePool) -> common::TestResult<i64> {
    common::project(pool, "sales").await?;
    let folder = common::folder(pool, "F").await?;
    common::dashboard(pool, folder.id).await
}

#[tokio::test]
async fn a_card_stored_before_the_settings_is_read_as_it_was_and_the_settings_survive_a_save() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let dashboard_id = place(&pool).await.unwrap();
    let input = WidgetInput {
        question_id: None,
        builder: None,
        tab_id: None,
        title: "Gauge".to_owned(),
        chart_type: ChartType::Gauge,
        sql_query: "SELECT 1".to_owned(),
        body: None,
        visual_config: parse(
            r#"{"x":null,"y":["v"],"range":{"min":"0","max":"1","cuts":["0.3","0.6"]}}"#,
        )
        .unwrap(),
        position: 0,
        width: 2,
        height: 2,
        project_id: Some(1),
        rows_sql: None,
    };
    let created = widgets::create(&pool, dashboard_id, &input).await.unwrap();
    assert_eq!(created.visual_config, input.visual_config);
    assert_eq!(
        widgets::get(&pool, created.id)
            .await
            .unwrap()
            .widget
            .visual_config,
        input.visual_config
    );

    sqlx::query(
        "UPDATE questions_all SET visual_config_json = ? \
         WHERE id = (SELECT question_id FROM widgets WHERE id = ?)",
    )
    .bind(r#"{"x":"city","y":["total"],"money":["total"]}"#)
    .bind(created.id)
    .execute(&pool)
    .await
    .unwrap();
    let old = widgets::get(&pool, created.id).await.unwrap().widget;
    assert_eq!(old.visual_config.range, None);
    assert_eq!(old.visual_config.money, ["total"]);
}
