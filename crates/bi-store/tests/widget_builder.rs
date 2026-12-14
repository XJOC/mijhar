//! A card's builder definition: written and read back through `BuilderDef`,
//! refused on text cards and when invalid, and left unread by every read
//! that is not for an admin.

mod common;

use bi_store::StoreError;
use bi_store::builder::{BuilderDef, ColumnRef, Condition, Measure, MeasureFn, Op, TableColumn};
use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::widgets::{self, WidgetInput};
use bi_store::widget_rules::content_fits;
use serde_json::json;
use sqlx::SqlitePool;

fn definition() -> BuilderDef {
    BuilderDef {
        version: 1,
        source: None,
        any_of: None,
        bin_width: None,
        running: false,
        table: "orders".to_owned(),
        joins: Vec::new(),
        computed: Vec::new(),
        conditions: vec![Condition {
            column: ColumnRef::Table(TableColumn {
                table: "orders".to_owned(),
                name: "status".to_owned(),
            }),
            op: Op::Is,
            values: Some(vec!["done".to_owned()]),
            unit: None,
            count: None,
            current: None,
            filter: None,
            from: None,
            to: None,
        }],
        measures: vec![Measure {
            func: MeasureFn::Count,
            column: None,
            alias: "n".to_owned(),
        }],
        breakdowns: Vec::new(),
        columns: Vec::new(),
        sort: Vec::new(),
        limit: None,
    }
}

fn input(builder: Option<BuilderDef>) -> WidgetInput {
    WidgetInput {
        question_id: None,
        tab_id: None,
        title: "Orders".to_owned(),
        chart_type: ChartType::Kpi,
        sql_query: "SELECT COUNT(*) AS n FROM `orders`".to_owned(),
        body: None,
        visual_config: VisualConfig::default(),
        rows_sql: None,
        position: 0,
        width: 2,
        height: 1,
        project_id: Some(1),
        builder,
    }
}

async fn dashboard(pool: &SqlitePool) -> common::TestResult<i64> {
    common::project(pool, "sales").await?;
    let folder = common::folder(pool, "F").await?;
    common::dashboard(pool, folder.id).await
}

async fn stored(pool: &SqlitePool, id: i64) -> common::TestResult<Option<String>> {
    let text = sqlx::query_scalar("SELECT builder_json FROM cards WHERE id = ?")
        .bind(id)
        .fetch_one(pool)
        .await?;
    Ok(text)
}

#[tokio::test]
async fn a_definition_is_stored_as_its_json_and_read_back() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let dashboard_id = dashboard(&pool).await.unwrap();

    let made = widgets::create(&pool, dashboard_id, &input(Some(definition())))
        .await
        .unwrap();
    assert_eq!(made.builder, Some(definition()));
    let text = stored(&pool, made.id).await.unwrap().unwrap();
    assert_eq!(text, serde_json::to_string(&definition()).unwrap());

    let found = widgets::get_with_builder(&pool, made.id).await.unwrap();
    assert_eq!(found.widget.builder, Some(definition()));
    let listed = widgets::list_with_builder(&pool, dashboard_id)
        .await
        .unwrap();
    assert_eq!(listed[0].builder, Some(definition()));
}

#[tokio::test]
async fn a_card_without_one_stores_null() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let dashboard_id = dashboard(&pool).await.unwrap();
    let made = widgets::create(&pool, dashboard_id, &input(None))
        .await
        .unwrap();
    assert_eq!(made.builder, None);
    assert_eq!(stored(&pool, made.id).await.unwrap(), None);
    let found = widgets::get_with_builder(&pool, made.id).await.unwrap();
    assert_eq!(found.widget.builder, None);
}

#[tokio::test]
async fn saving_none_detaches_the_card_from_its_definition() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let dashboard_id = dashboard(&pool).await.unwrap();
    let made = widgets::create(&pool, dashboard_id, &input(Some(definition())))
        .await
        .unwrap();

    let mut other = definition();
    other.limit = Some(5);
    let updated = widgets::update(&pool, made.id, &input(Some(other.clone())))
        .await
        .unwrap();
    assert_eq!(updated.builder, Some(other));

    let detached = widgets::update(&pool, made.id, &input(None)).await.unwrap();
    assert_eq!(detached.builder, None);
    assert_eq!(stored(&pool, made.id).await.unwrap(), None);
}

/// Reads for anyone but an admin leave the column alone: a value that would
/// not parse does not fail them, and the card comes back without a definition.
#[tokio::test]
async fn the_plain_reads_do_not_touch_the_column() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let dashboard_id = dashboard(&pool).await.unwrap();
    let made = widgets::create(&pool, dashboard_id, &input(Some(definition())))
        .await
        .unwrap();
    sqlx::query(
        "UPDATE questions_all SET builder_json = 'not json' \
         WHERE id = (SELECT question_id FROM widgets WHERE id = ?)",
    )
    .bind(made.id)
    .execute(&pool)
    .await
    .unwrap();

    assert_eq!(
        widgets::list(&pool, dashboard_id).await.unwrap()[0].builder,
        None
    );
    assert_eq!(
        widgets::get(&pool, made.id).await.unwrap().widget.builder,
        None
    );
    assert!(widgets::get_with_builder(&pool, made.id).await.is_err());
    assert!(
        widgets::list_with_builder(&pool, dashboard_id)
            .await
            .is_err()
    );
}

#[tokio::test]
async fn a_stored_definition_that_drifted_from_its_struct_is_an_error_not_a_default() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let dashboard_id = dashboard(&pool).await.unwrap();
    let made = widgets::create(&pool, dashboard_id, &input(Some(definition())))
        .await
        .unwrap();
    let mut value = serde_json::to_value(definition()).unwrap();
    value["extra"] = json!(true);
    sqlx::query(
        "UPDATE questions_all SET builder_json = ? \
         WHERE id = (SELECT question_id FROM widgets WHERE id = ?)",
    )
    .bind(value.to_string())
    .bind(made.id)
    .execute(&pool)
    .await
    .unwrap();
    let err = widgets::get_with_builder(&pool, made.id).await.unwrap_err();
    assert!(matches!(err, StoreError::Database(_)));
}

#[test]
fn a_chart_with_a_valid_definition_fits() {
    assert!(content_fits(&input(None)));
    assert!(content_fits(&input(Some(definition()))));
}

#[test]
fn a_chart_with_a_definition_that_breaks_a_rule_does_not_fit() {
    let mut broken = definition();
    broken.version = 2;
    assert!(!content_fits(&input(Some(broken))));
    let mut broken = definition();
    broken.table = "bad`name".to_owned();
    assert!(!content_fits(&input(Some(broken))));
}

#[test]
fn text_and_heading_cards_never_carry_a_definition() {
    let text = WidgetInput {
        title: String::new(),
        chart_type: ChartType::Text,
        sql_query: String::new(),
        body: Some("hello".to_owned()),
        height: 2,
        project_id: None,
        ..input(None)
    };
    let heading = WidgetInput {
        chart_type: ChartType::Heading,
        body: Some("Sales".to_owned()),
        width: 24,
        height: 1,
        ..text.clone()
    };
    assert!(content_fits(&text));
    assert!(content_fits(&heading));
    for card in [text, heading] {
        let with = WidgetInput {
            builder: Some(definition()),
            ..card
        };
        assert!(!content_fits(&with));
    }
}
