mod builder_common;
mod common;

use bi_store::StoreError;
use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::catalog::{
    self, Meaning, Metric, MetricBindings, MetricFormula, Model, ModelDefinition, ModelField,
    metric_in, metric_placements_in, metric_use_in, metrics_for_review_in, metrics_in,
    place_metric_in, save_metric_in, stop_metric_in,
};
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::tabs::TabError;
use bi_store::repos::trash::{self, Kind};
use bi_store::repos::widgets::{self, WidgetInput};
use bi_store::repos::{edit_reviews, permissions};
use common::TestResult;
use sqlx::SqlitePool;

#[tokio::test]
async fn stale_publication_cannot_overwrite_the_new_formula_or_advance_access() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (model, _) = source(&pool).await?;
    let mut tx = edit_reviews::begin(&pool).await?;
    let mut draft = save_metric_in(&mut tx, &new_metric(&model), model.revision).await?;
    assert_eq!(draft.revision, 1);
    tx.commit().await?;

    let old = trash::access_revision(&pool).await?;
    let mut tx = edit_reviews::begin(&pool).await?;
    draft.formula.discounts = Some("discounts".into());
    assert!(matches!(
        save_metric_in(&mut tx, &draft, model.revision + 1).await,
        Err(StoreError::Conflict)
    ));
    assert!(
        metric_in(&mut tx, draft.id)
            .await?
            .formula
            .discounts
            .is_none()
    );
    let next = save_metric_in(&mut tx, &draft, model.revision).await?;
    assert_eq!((next.id, next.revision), (draft.id, 2));
    tx.commit().await?;

    let current = trash::access_revision(&pool).await?;
    assert!(current > old);
    let mut tx = edit_reviews::begin(&pool).await?;
    draft.formula.discounts = None;
    assert!(matches!(
        save_metric_in(&mut tx, &draft, model.revision).await,
        Err(StoreError::Conflict)
    ));
    permissions::require_revision(&mut tx, current).await?;
    assert_eq!(metric_in(&mut tx, draft.id).await?, next);
    assert!(matches!(
        stop_metric_in(&mut tx, draft.id, draft.revision).await,
        Err(StoreError::Conflict)
    ));
    assert_eq!(metrics_in(&mut tx, model.id).await?, vec![next]);
    stop_metric_in(&mut tx, draft.id, 2).await?;
    let review = metrics_for_review_in(&mut tx, model.id).await?;
    let restored = save_metric_in(&mut tx, &review[0], model.revision).await?;
    assert_eq!(restored.revision, 4);
    assert_eq!(metric_in(&mut tx, draft.id).await?, restored);
    Ok(())
}

fn new_metric(model: &Model) -> Metric {
    Metric {
        id: 0,
        model_id: model.id,
        revision: 0,
        name: "Net".into(),
        formula: MetricFormula {
            unit: "riyal".into(),
            gross: "gross".into(),
            returns: "returns".into(),
            discounts: None,
        },
    }
}

async fn source(pool: &SqlitePool) -> TestResult<(Model, i64)> {
    let folder_id = common::folder(pool, "Sales").await?.id;
    let project_id = common::project(pool, "sales").await?.id;
    let builder = serde_json::from_value(builder_common::plain())?;
    let input = QuestionInput {
        folder_id,
        project_id,
        title: "Orders".into(),
        chart_type: ChartType::Table,
        sql_query: bi_store::builder::generate_sql(&builder)?,
        builder: Some(builder),
        rows_sql: None,
        visual_config: VisualConfig::default(),
        filters: vec![],
    };
    let question = questions::create(pool, &input).await?;
    let fields = [
        ("gross", Meaning::Money, "decimal"),
        ("returns", Meaning::Money, "decimal"),
        ("discounts", Meaning::Money, "decimal"),
        ("branch", Meaning::Dimension, "varchar"),
        ("day", Meaning::Date, "date"),
    ]
    .map(|(key, meaning, data_type)| ModelField {
        key: key.into(),
        column: key.into(),
        label: key.into(),
        description: key.into(),
        data_type: data_type.into(),
        meaning,
        unit: (meaning == Meaning::Money).then(|| "riyal".into()),
        stamp: key.repeat(8),
    })
    .into();
    let def = ModelDefinition {
        name: "Orders".into(),
        description: "All orders".into(),
        grain: "One order".into(),
        row_stamp: "b".repeat(64),
        fields,
    };
    let mut tx = edit_reviews::begin(pool).await?;
    let model = catalog::save_model_in(&mut tx, question.id, project_id, 0, &def).await?;
    tx.commit().await?;
    Ok((model, folder_id))
}

fn card(model: &Model) -> WidgetInput {
    WidgetInput {
        question_id: None,
        project_id: Some(model.project_id),
        title: "Net sales".into(),
        chart_type: ChartType::Kpi,
        sql_query: String::new(),
        body: None,
        builder: None,
        rows_sql: None,
        visual_config: VisualConfig::default(),
        tab_id: None,
        position: 0,
        width: 4,
        height: 1,
    }
}

#[tokio::test]
async fn reference_failure_rolls_back_both_widget_and_private_question() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (model, folder) = source(&pool).await?;
    let board = common::dashboard(&pool, folder).await?;
    let mut tx = edit_reviews::begin(&pool).await?;
    let metric = save_metric_in(&mut tx, &new_metric(&model), model.revision).await?;
    sqlx::query(
        "CREATE TEMP TRIGGER refuse_use BEFORE INSERT ON metric_uses
         BEGIN SELECT RAISE(ABORT, 'refused'); END",
    )
    .execute(&mut *tx)
    .await?;
    let input = card(&model);
    let all = MetricBindings::default();
    let result = place_metric_in(&mut tx, board, &input, &metric, model.revision, &all).await;
    assert!(matches!(
        result,
        Err(TabError::Store(StoreError::Database(_)))
    ));
    tx.commit().await?;
    assert!(widgets::list(&pool, board).await?.is_empty());
    let count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM questions_all WHERE folder_id IS NULL")
            .fetch_one(&pool)
            .await?;
    assert_eq!(count, 0);
    Ok(())
}

#[tokio::test]
async fn all_placements_survive_a_stop_including_repeated_and_trashed_ones() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (model, folder) = source(&pool).await?;
    let first = common::dashboard(&pool, folder).await?;
    let second = common::dashboard(&pool, folder).await?;
    let mut tx = edit_reviews::begin(&pool).await?;
    let rev = model.revision;
    let metric = save_metric_in(&mut tx, &new_metric(&model), rev).await?;
    let input = card(&model);
    let all = MetricBindings::default();
    let scope = MetricBindings {
        branch_field: Some("branch".into()),
        branch_value: Some("Riyadh".into()),
        ..MetricBindings::default()
    };
    let b = place_metric_in(&mut tx, second, &input, &metric, rev, &scope).await?;
    let a = place_metric_in(&mut tx, first, &input, &metric, rev, &all).await?;
    let c = place_metric_in(&mut tx, first, &input, &metric, rev, &all).await?;
    assert!(a.question.is_none() && a.sql_query.is_empty() && a.builder.is_none());
    tx.commit().await?;

    trash::trash_dashboard(&pool, second).await?;
    let old = trash::access_revision(&pool).await?;
    let mut tx = edit_reviews::begin(&pool).await?;
    stop_metric_in(&mut tx, metric.id, metric.revision).await?;
    assert!(permissions::require_revision(&mut tx, old).await.is_err());
    assert!(matches!(
        metric_in(&mut tx, metric.id).await,
        Err(StoreError::NotFound)
    ));
    assert!(metrics_in(&mut tx, model.id).await?.is_empty());
    let review = metrics_for_review_in(&mut tx, model.id).await?;
    assert_eq!(review[0].revision, metric.revision + 1);
    let uses = metric_placements_in(&mut tx, metric.id).await?;
    assert_eq!(uses.len(), 3);
    assert_eq!(
        [uses[0].widget_id, uses[1].widget_id, uses[2].widget_id],
        [a.id, c.id, b.id]
    );
    assert!(!uses[0].trashed && uses[2].trashed);
    assert_eq!(uses[0].bindings, all);
    assert_eq!(uses[2].bindings, scope);
    assert_eq!(
        metric_use_in(&mut tx, b.id).await?.unwrap().metric_id,
        metric.id
    );
    assert!(matches!(
        place_metric_in(&mut tx, first, &input, &review[0], rev, &all).await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    tx.commit().await?;

    trash::purge(&pool, Kind::Dashboard, second).await?;
    let mut conn = pool.acquire().await?;
    assert!(metric_use_in(&mut conn, b.id).await?.is_none());
    assert_eq!(metric_placements_in(&mut conn, metric.id).await?.len(), 2);
    Ok(())
}

#[tokio::test]
async fn purging_the_model_source_keeps_the_reference_but_blocks_publication() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (model, folder) = source(&pool).await?;
    let board = common::dashboard(&pool, folder).await?;
    let mut tx = edit_reviews::begin(&pool).await?;
    let rev = model.revision;
    let metric = save_metric_in(&mut tx, &new_metric(&model), rev).await?;
    let input = card(&model);
    let all = MetricBindings::default();
    let widget = place_metric_in(&mut tx, board, &input, &metric, rev, &all).await?;
    tx.commit().await?;

    trash::trash_question(&pool, model.question_id).await?;
    trash::purge(&pool, Kind::Question, model.question_id).await?;
    let mut tx = edit_reviews::begin(&pool).await?;
    let link = metric_use_in(&mut tx, widget.id).await?.unwrap();
    assert_eq!(link.metric_id, metric.id);
    assert!(matches!(
        metric_in(&mut tx, metric.id).await,
        Err(StoreError::NotFound)
    ));
    assert!(matches!(
        save_metric_in(&mut tx, &metric, rev).await,
        Err(StoreError::Conflict)
    ));
    Ok(())
}

#[tokio::test]
async fn placement_rejects_stale_versions_wrong_project_sql_and_partial_scope() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (model, folder) = source(&pool).await?;
    let board = common::dashboard(&pool, folder).await?;
    let other = common::project(&pool, "other").await?;
    let mut tx = edit_reviews::begin(&pool).await?;
    let rev = model.revision;
    let mut draft = new_metric(&model);
    draft.formula.unit = "halala".into();
    assert!(matches!(
        save_metric_in(&mut tx, &draft, rev).await,
        Err(StoreError::InvalidInput)
    ));
    let metric = save_metric_in(&mut tx, &new_metric(&model), rev).await?;
    let mut input = card(&model);
    let mut scope = MetricBindings::default();
    let next = save_metric_in(&mut tx, &metric, rev).await?;
    assert!(matches!(
        place_metric_in(&mut tx, board, &input, &metric, rev, &scope).await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    assert!(matches!(
        place_metric_in(&mut tx, board, &input, &next, rev + 1, &scope).await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    input.project_id = Some(other.id);
    assert!(matches!(
        place_metric_in(&mut tx, board, &input, &next, rev, &scope).await,
        Err(TabError::Store(StoreError::InvalidInput))
    ));
    input.project_id = Some(model.project_id);
    input.sql_query = "SELECT 1".into();
    assert!(matches!(
        place_metric_in(&mut tx, board, &input, &next, rev, &scope).await,
        Err(TabError::Store(StoreError::InvalidInput))
    ));
    input.sql_query.clear();
    scope.branch_field = Some("branch".into());
    assert!(matches!(
        place_metric_in(&mut tx, board, &input, &next, rev, &scope).await,
        Err(TabError::Store(StoreError::InvalidInput))
    ));
    scope.branch_value = Some("Riyadh".into());
    scope.date_field = Some("day".into());
    scope.from = Some("start".into());
    assert!(matches!(
        place_metric_in(&mut tx, board, &input, &next, rev, &scope).await,
        Err(TabError::Store(StoreError::InvalidInput))
    ));
    tx.commit().await?;
    assert!(widgets::list(&pool, board).await?.is_empty());
    Ok(())
}

#[tokio::test]
async fn unreadable_bindings_block_both_reference_and_impact_reads() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (model, folder) = source(&pool).await?;
    let board = common::dashboard(&pool, folder).await?;
    let mut tx = edit_reviews::begin(&pool).await?;
    let rev = model.revision;
    let metric = save_metric_in(&mut tx, &new_metric(&model), rev).await?;
    let input = card(&model);
    let all = MetricBindings::default();
    place_metric_in(&mut tx, board, &input, &metric, rev, &all).await?;
    let bad = place_metric_in(&mut tx, board, &input, &metric, rev, &all).await?;
    sqlx::query("UPDATE metric_uses SET bindings_json = ? WHERE widget_id = ?")
        .bind(r#"{"extra":1}"#)
        .bind(bad.id)
        .execute(&mut *tx)
        .await?;
    assert!(metric_use_in(&mut tx, bad.id).await.is_err());
    assert!(metric_placements_in(&mut tx, metric.id).await.is_err());
    Ok(())
}
