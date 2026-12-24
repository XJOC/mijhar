use bi_store::builder::BuilderDef;
use bi_store::models::Project;
use bi_store::repos::catalog::{Meaning, Model, ModelDefinition, ModelField, ModelStep, Operation};
use serde_json::json;
use sqlx::{SqliteConnection, SqlitePool};

use super::super::source::{Output, Source};
use super::step;
use crate::error::AppError;
use crate::test_support::{self, fixtures};

#[tokio::test]
async fn a_replacement_column_cannot_resume_a_sum_until_explicitly_rebound() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (mut model, mut source) = shipments(&state.pool).await;
    let mut db = state.pool.acquire().await.unwrap();
    sqlx::query("CREATE TEMP TABLE shipments(city TEXT, parcels INTEGER, verified INTEGER)")
        .execute(&mut *db)
        .await
        .unwrap();
    sqlx::query("INSERT INTO shipments VALUES ('جدة',4,3), ('A',6,6), ('جدة',2,2), ('B',5,4)")
        .execute(&mut *db)
        .await
        .unwrap();

    let sum = sum();
    let count = jeddah();
    assert_eq!(value(&mut db, &source, &model, &sum).await, 17);
    assert_eq!(value(&mut db, &source, &model, &count).await, 2);

    source.def = rows("verified");
    source.columns[1] = output("verified", "int", 'c');
    assert!(matches!(
        step::sql(&source, &model, &sum),
        Err(AppError::Conflict)
    ));
    assert_eq!(value(&mut db, &source, &model, &count).await, 2);

    model.revision += 1;
    model.definition.fields[1].column = "verified".into();
    assert!(step::sql(&source, &model, &sum).is_err());
    model.definition.fields[1]
        .stamp
        .clone_from(&source.columns[1].stamp);
    assert_eq!(value(&mut db, &source, &model, &count).await, 2);
    assert_eq!(value(&mut db, &source, &model, &sum).await, 15);

    source.row_stamp = "d".repeat(64);
    for step in [count, sum] {
        assert!(matches!(
            step::sql(&source, &model, &step),
            Err(AppError::Conflict)
        ));
    }
}

async fn value(db: &mut SqliteConnection, source: &Source, model: &Model, step: &ModelStep) -> i64 {
    // These two builder operations have the same syntax on SQLite and MySQL.
    let sql = step::sql(source, model, step).unwrap();
    bi_engine::guard::check(&sql, &source.project.db_name).unwrap();
    sqlx::query_scalar(sqlx::AssertSqlSafe(sql))
        .fetch_one(db)
        .await
        .unwrap()
}

fn sum() -> ModelStep {
    ModelStep {
        operation: Operation::Sum,
        field: Some("quantity_key".into()),
        filter_field: None,
        filter_value: None,
    }
}

pub(super) fn jeddah() -> ModelStep {
    ModelStep {
        operation: Operation::Count,
        field: None,
        filter_field: Some("city_key".into()),
        filter_value: Some("جدة".into()),
    }
}

fn rows(quantity: &str) -> BuilderDef {
    serde_json::from_value(json!({
        "version": 1, "table": "shipments", "joins": [], "conditions": [],
        "computed": [], "breakdowns": [], "measures": [], "sort": [], "limit": null,
        "columns": [
            {"table": "shipments", "name": "city"},
            {"table": "shipments", "name": quantity}
        ]
    }))
    .unwrap()
}

fn output(name: &str, data_type: &str, stamp: char) -> Output {
    Output {
        name: name.into(),
        data_type: data_type.into(),
        stamp: stamp.to_string().repeat(64),
    }
}

fn field(output: &Output, key: &str, meaning: Meaning, unit: Option<&str>) -> ModelField {
    ModelField {
        key: key.into(),
        column: output.name.clone(),
        label: output.name.clone(),
        description: "Shipment field".into(),
        data_type: output.data_type.clone(),
        meaning,
        unit: unit.map(str::to_owned),
        stamp: output.stamp.clone(),
    }
}

pub(super) async fn shipments(pool: &SqlitePool) -> (Model, Source) {
    let project = fixtures::project(pool, "shipments", true).await;
    let source = source(project);
    let model = Model {
        id: 5,
        question_id: 12,
        project_id: source.project.id,
        active: true,
        revision: 1,
        definition: ModelDefinition {
            name: "Shipments".into(),
            description: "Completed shipments".into(),
            grain: "One shipment".into(),
            row_stamp: source.row_stamp.clone(),
            fields: vec![
                field(&source.columns[0], "city_key", Meaning::Dimension, None),
                field(
                    &source.columns[1],
                    "quantity_key",
                    Meaning::Quantity,
                    Some("parcels"),
                ),
            ],
        },
    };
    (model, source)
}

fn source(project: Project) -> Source {
    Source {
        project,
        def: rows("parcels"),
        row_stamp: "0".repeat(64),
        columns: vec![
            output("city", "varchar", 'a'),
            output("parcels", "int", 'b'),
        ],
    }
}

#[tokio::test]
async fn only_the_referenced_approved_fields_can_drive_the_outer_stage() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (mut model, mut source) = shipments(&state.pool).await;
    let mut count = jeddah();
    count.filter_field = Some("city".into());
    assert!(step::sql(&source, &model, &count).is_err());
    let mut total = sum();
    total.field = Some("parcels".into());
    assert!(step::sql(&source, &model, &total).is_err());

    source.columns[0].stamp = "b".repeat(64);
    assert!(step::sql(&source, &model, &jeddah()).is_err());
    assert!(step::sql(&source, &model, &sum()).is_ok());

    model.definition.fields[1].meaning = Meaning::Identifier;
    model.definition.fields[1].unit = None;
    assert!(step::sql(&source, &model, &sum()).is_err());
    let unfiltered = ModelStep {
        filter_field: None,
        filter_value: None,
        ..jeddah()
    };
    assert!(step::sql(&source, &model, &unfiltered).is_ok());
    model.active = false;
    assert!(step::sql(&source, &model, &unfiltered).is_err());
}

#[tokio::test]
async fn the_approved_physical_type_selects_the_comparison_and_validates_the_literal() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (mut model, mut source) = shipments(&state.pool).await;
    let mut step = ModelStep {
        filter_field: Some("quantity_key".into()),
        filter_value: Some("2".into()),
        ..jeddah()
    };
    let numeric = step::sql(&source, &model, &step).unwrap();
    assert!(numeric.ends_with(" = 2"));
    step.filter_value = Some("2 + 3".into());
    assert!(step::sql(&source, &model, &step).is_err());

    let field = &mut model.definition.fields[1];
    field.meaning = Meaning::Date;
    field.unit = None;
    field.data_type = "datetime".into();
    source.columns[1].data_type = "datetime".into();
    step.filter_value = Some("2023-02-29".into());
    assert!(step::sql(&source, &model, &step).is_err());
    step.filter_value = Some("2024-02-29".into());
    let date = step::sql(&source, &model, &step).unwrap();
    assert!(date.contains(" >= '2024-02-29'"));
    assert!(date.contains(" < '2024-02-29' + INTERVAL 1 DAY"));
}

#[tokio::test]
async fn malformed_operations_and_template_values_cannot_change_the_query() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (model, source) = shipments(&state.pool).await;
    let mut filter = jeddah();
    filter.filter_value = Some("O'Brien".into());
    assert!(
        step::sql(&source, &model, &filter)
            .unwrap()
            .contains("'O''Brien'")
    );
    for invalid in [
        ModelStep {
            field: None,
            ..sum()
        },
        ModelStep {
            field: sum().field,
            ..jeddah()
        },
        ModelStep {
            filter_field: None,
            ..jeddah()
        },
        ModelStep {
            filter_value: None,
            ..jeddah()
        },
        ModelStep {
            filter_value: Some("{{name}}".into()),
            ..jeddah()
        },
        ModelStep {
            filter_value: Some("a".repeat(501)),
            ..jeddah()
        },
    ] {
        assert!(step::sql(&source, &model, &invalid).is_err());
    }
}
