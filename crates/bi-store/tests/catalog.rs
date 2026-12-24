mod builder_common;
mod common;

use bi_store::StoreError;
use bi_store::builder::generate_sql;
use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::catalog::{
    self, Meaning, Model, ModelDefinition, ModelField, ModelStep, Operation,
};
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::trash::{self, Kind};
use bi_store::repos::{edit_reviews, permissions, widgets};
use common::TestResult;
use sqlx::migrate::Migrator;
use sqlx::{Connection, SqliteConnection, SqlitePool};

#[tokio::test]
async fn losing_the_source_never_turns_a_metric_into_an_ordinary_card() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (model, folder) = published(&pool).await?;
    let board = common::dashboard(&pool, folder).await?;
    let card = common::card(&pool, board, None, model.project_id).await?;
    sqlx::query(
        "UPDATE questions_all SET sql_query = ''
         WHERE id = (SELECT question_id FROM widgets WHERE id = ?)",
    )
    .bind(card)
    .execute(&pool)
    .await?;
    let metric: i64 = sqlx::query_scalar(
        "INSERT INTO catalog_metrics (model_id, revision, name, formula_json)
         VALUES (?, 1, 'Net', '{\"unit\":\"riyal\",\"gross\":\"gross\",\"returns\":\"returns\"}')
         RETURNING id",
    )
    .bind(model.id)
    .fetch_one(&pool)
    .await?;
    sqlx::query(
        "INSERT INTO metric_uses (widget_id, metric_id, bindings_json) VALUES (?, ?, '{}')",
    )
    .bind(card)
    .bind(metric)
    .execute(&pool)
    .await?;

    let before = access(&pool).await?;
    trash::trash_question(&pool, model.question_id).await?;
    assert!(access(&pool).await? > before);
    assert!(matches!(
        catalog::model(&pool, model.id).await,
        Err(StoreError::NotFound)
    ));
    trash::restore(&pool, Kind::Question, model.question_id).await?;
    assert!(!catalog::model(&pool, model.id).await?.active);
    trash::trash_question(&pool, model.question_id).await?;
    trash::purge(&pool, Kind::Question, model.question_id).await?;
    let link: (Option<i64>, bool, bool, String) = sqlx::query_as(
        "SELECT m.question_id, m.active, c.active, q.sql_query
         FROM metric_uses u JOIN catalog_metrics c ON c.id = u.metric_id
         JOIN catalog_models m ON m.id = c.model_id JOIN widgets w ON w.id = u.widget_id
         JOIN questions q ON q.id = w.question_id WHERE u.widget_id = ? AND c.id = ?",
    )
    .bind(card)
    .bind(metric)
    .fetch_one(&pool)
    .await?;
    assert_eq!(link, (None, false, false, String::new()));
    widgets::delete(&pool, card).await?;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM metric_uses")
        .fetch_one(&pool)
        .await?;
    assert_eq!(count, 0);
    Ok(())
}

async fn access(pool: &SqlitePool) -> TestResult<i64> {
    Ok(
        sqlx::query_scalar("SELECT revision FROM field_state WHERE id = 1")
            .fetch_one(pool)
            .await?,
    )
}

fn field(key: &str, meaning: Meaning, unit: Option<&str>) -> ModelField {
    ModelField {
        key: key.into(),
        column: format!("{key}_column"),
        label: key.into(),
        description: format!("Description of {key}"),
        data_type: if key == "city" { "varchar" } else { "int" }.into(),
        meaning,
        unit: unit.map(String::from),
        stamp: key.into(),
    }
}

async fn published(pool: &SqlitePool) -> TestResult<(Model, i64)> {
    let folder_id = common::folder(pool, "Shipments").await?.id;
    let project_id = common::project(pool, "shipments").await?.id;
    let builder = serde_json::from_value(builder_common::plain())?;
    let input = QuestionInput {
        folder_id,
        project_id,
        title: "Orders".into(),
        chart_type: ChartType::Table,
        sql_query: generate_sql(&builder)?,
        builder: Some(builder),
        rows_sql: None,
        visual_config: VisualConfig::default(),
        filters: vec![],
    };
    let question = questions::create(pool, &input).await?;
    let definition = ModelDefinition {
        name: "Completed orders".into(),
        description: "Completed shipments".into(),
        grain: "One shipment".into(),
        row_stamp: "orders".into(),
        fields: vec![
            field("city", Meaning::Dimension, None),
            field("parcels", Meaning::Quantity, Some("items")),
            field("gross", Meaning::Money, Some("riyal")),
            field("returns", Meaning::Money, Some("riyal")),
        ],
    };
    let mut tx = edit_reviews::begin(pool).await?;
    let model = catalog::save_model_in(&mut tx, question.id, project_id, 0, &definition).await?;
    tx.commit().await?;
    Ok((model, folder_id))
}

fn count_city() -> ModelStep {
    ModelStep {
        operation: Operation::Count,
        field: None,
        filter_field: Some("city".into()),
        filter_value: Some("Jeddah".into()),
    }
}

#[tokio::test]
async fn a_stale_review_or_rollback_cannot_publish_or_add_dependencies() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (model, folder) = published(&pool).await?;
    let id = model.id;
    let q = model.question_id;
    let p = model.project_id;
    assert_eq!(model.revision, 1);
    assert_eq!(
        catalog::models(&pool, p).await?,
        std::slice::from_ref(&model)
    );
    assert_eq!(
        catalog::model_for_question(&pool, q).await?.as_ref(),
        Some(&model)
    );
    let old = trash::access_revision(&pool).await?;
    let mut tx = edit_reviews::begin(&pool).await?;
    let count = count_city();
    let first = catalog::create_derived_in(&mut tx, id, 1, folder, "City", &count).await?;
    assert_eq!(catalog::derived(&mut *tx, first.id).await?, first);
    assert!(matches!(
        permissions::require_revision(&mut tx, old).await,
        Err(StoreError::Conflict)
    ));
    tx.rollback().await?;
    assert_eq!(trash::access_revision(&pool).await?, old);
    assert!(catalog::derived_for_model(&pool, id).await?.is_empty());

    let mut tx = edit_reviews::begin(&pool).await?;
    let mut changed = model.definition;
    changed.description = "New description".into();
    let next = catalog::save_model_in(&mut tx, q, p, 1, &changed).await?;
    assert_eq!((next.id, next.revision), (id, 2));
    for stale in [0, 1] {
        assert!(matches!(
            catalog::save_model_in(&mut tx, q, p, stale, &changed).await,
            Err(StoreError::Conflict)
        ));
    }
    assert!(matches!(
        catalog::create_derived_in(&mut tx, id, 1, folder, "City", &count).await,
        Err(StoreError::Conflict)
    ));
    assert!(matches!(
        catalog::stop_model_in(&mut tx, id, 1).await,
        Err(StoreError::Conflict)
    ));
    tx.commit().await?;
    assert_eq!(catalog::model(&pool, id).await?, next);
    assert!(trash::access_revision(&pool).await? > old);
    Ok(())
}

#[tokio::test]
async fn only_approved_keys_can_be_saved_and_only_while_active() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (model, folder) = published(&pool).await?;
    let id = model.id;
    let mut tx = edit_reviews::begin(&pool).await?;
    let mut step = count_city();
    let count = catalog::create_derived_in(&mut tx, id, 1, folder, "City", &step).await?;
    step.filter_value = None;
    assert!(matches!(
        catalog::create_derived_in(&mut tx, id, 1, folder, "No value", &step).await,
        Err(StoreError::InvalidInput)
    ));
    step.filter_field = None;
    step.operation = Operation::Sum;
    for key in ["city", "parcels_column", "unknown"] {
        step.field = Some(key.into());
        assert!(matches!(
            catalog::create_derived_in(&mut tx, id, 1, folder, "Invalid", &step).await,
            Err(StoreError::InvalidInput)
        ));
    }
    step.field = Some("parcels".into());
    let sum = catalog::create_derived_in(&mut tx, id, 1, folder, "Sum", &step).await?;
    let stopped = catalog::stop_model_in(&mut tx, id, 1).await?;
    assert!(!stopped.active);
    assert_eq!(stopped.revision, 2);
    assert!(matches!(
        catalog::create_derived_in(&mut tx, id, 2, folder, "Stopped", &step).await,
        Err(StoreError::Conflict)
    ));
    tx.commit().await?;
    assert_eq!(catalog::derived_for_model(&pool, id).await?, [count, sum]);
    let regular: i64 = sqlx::query_scalar("SELECT count(*) FROM questions_all")
        .fetch_one(&pool)
        .await?;
    assert_eq!(regular, 1);
    Ok(())
}

#[tokio::test]
async fn ordinary_projection_edits_keep_proofs_but_rotation_withdraws_approval() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (model, _) = published(&pool).await?;
    let old = access(&pool).await?;
    let mut projection = builder_common::plain();
    projection["columns"] = serde_json::json!([builder_common::col("orders", "city_column")]);
    let builder = serde_json::from_value(projection)?;
    sqlx::query("UPDATE questions_all SET sql_query = ?, builder_json = ? WHERE id = ?")
        .bind(generate_sql(&builder)?)
        .bind(serde_json::to_string(&builder)?)
        .bind(model.question_id)
        .execute(&pool)
        .await?;
    assert!(access(&pool).await? > old);
    let current = catalog::model(&pool, model.id).await?;
    assert!(current.active);
    assert!(current.revision > model.revision);
    assert_eq!(current.definition, model.definition);
    let changed = access(&pool).await?;
    let mut tx = edit_reviews::begin(&pool).await?;
    let stale = catalog::save_model_in(
        &mut tx,
        model.question_id,
        model.project_id,
        model.revision,
        &model.definition,
    )
    .await;
    assert!(matches!(stale, Err(StoreError::Conflict)));
    sqlx::query("UPDATE projects SET db_name = 'other' WHERE id = ?")
        .bind(model.project_id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    assert!(access(&pool).await? > changed);
    assert!(!catalog::model(&pool, model.id).await?.active);
    Ok(())
}

#[tokio::test]
async fn invalid_input_and_unknown_stored_fields_never_get_silent_defaults() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (model, _) = published(&pool).await?;
    let mut tx = edit_reviews::begin(&pool).await?;
    let q = model.question_id;
    let p = model.project_id;
    let mut duplicate = model.definition.clone();
    duplicate.fields[1].key = "city".into();
    let mut too_large = model.definition.clone();
    too_large.description = "x".repeat(65_536);
    let mut bad_unit = model.definition.clone();
    bad_unit.fields[2].unit = Some("items".into());
    for invalid in [duplicate, too_large, bad_unit] {
        assert!(matches!(
            catalog::save_model_in(&mut tx, q, p, 1, &invalid).await,
            Err(StoreError::InvalidInput)
        ));
    }
    assert_eq!(catalog::model(&mut *tx, model.id).await?, model);
    sqlx::query(
        "UPDATE catalog_models SET definition_json = json_set(definition_json, '$.sql', 'x')",
    )
    .execute(&mut *tx)
    .await?;
    assert!(catalog::models(&mut *tx, p).await.is_err());
    tx.rollback().await?;
    assert_eq!(catalog::model(&pool, model.id).await?, model);
    Ok(())
}

#[tokio::test]
async fn upgrade_from_029_preserves_existing_cards_and_access() -> TestResult<()> {
    static MIGRATOR: Migrator = sqlx::migrate!("./migrations");
    let mut conn = SqliteConnection::connect("sqlite::memory:").await?;
    MIGRATOR.run_to(29, &mut conn).await?;
    sqlx::raw_sql(
        "INSERT INTO projects (id, name, slug, db_name, db_host, db_port, db_user)
             VALUES (1, 'Sales', 'sales', 'sales', 'local', 3306, 'test');
         INSERT INTO folders (id, name) VALUES (1, 'Orders');
         INSERT INTO dashboards_all (id, folder_id, title) VALUES (1, 1, 'Board');
         INSERT INTO questions_all (id, project_id, title, chart_type, sql_query)
             VALUES (1, 1, 'Old', 'kpi', 'SELECT 1');
         INSERT INTO widgets (dashboard_id, question_id) VALUES (1, 1);
         UPDATE field_state SET revision = 7, lock_revision = 3 WHERE id = 1;",
    )
    .execute(&mut conn)
    .await?;
    MIGRATOR.run_to(30, &mut conn).await?;
    let row: (String, i64, i64) = sqlx::query_as(
        "SELECT sql_query, revision, write_revision FROM cards CROSS JOIN field_state",
    )
    .fetch_one(&mut conn)
    .await?;
    assert_eq!(row, ("SELECT 1".into(), 7, 10));
    assert!(catalog::models(&mut conn, 1).await?.is_empty());
    assert!(catalog::metric_use_in(&mut conn, 1).await?.is_none());
    assert!(
        sqlx::query("PRAGMA foreign_key_check")
            .fetch_optional(&mut conn)
            .await?
            .is_none()
    );
    Ok(())
}
