mod common;

use std::time::Duration;

use bi_store::StoreError;
use bi_store::json_fields::{DashboardFilter, FilterKind, VisualConfig};
use bi_store::models::ChartType;
use bi_store::repos::dashboards;
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::tabs::TabError;
use bi_store::repos::trash::access_revision;
use bi_store::repos::widgets::{self, WidgetInput};
use common::TestResult;

fn private_card(project: i64) -> WidgetInput {
    WidgetInput {
        question_id: None,
        tab_id: None,
        title: "Total".into(),
        chart_type: ChartType::Kpi,
        sql_query: "SELECT 1".into(),
        body: None,
        visual_config: VisualConfig::default(),
        rows_sql: None,
        position: 0,
        width: 3,
        height: 1,
        project_id: Some(project),
        builder: None,
    }
}

#[tokio::test]
async fn private_card_checks_after_waiting_for_the_writer() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let folder = common::folder(&pool, "Folder").await?;
    let board = common::dashboard(&pool, folder.id).await?;
    let project = common::project(&pool, "sales").await?;
    let mut input = private_card(project.id);
    let source = dashboards::get(&pool, board).await?;
    let old = access_revision(&pool).await?;
    let mut writer = pool.begin_with("BEGIN IMMEDIATE").await?;
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(project.id)
        .execute(&mut *writer)
        .await?;
    let (result, committed) = tokio::join!(input.create_on(&pool, &source, None, old), async {
        tokio::time::sleep(Duration::from_millis(30)).await;
        writer.commit().await
    });
    committed?;
    assert!(matches!(result, Err(TabError::Store(StoreError::Conflict))));
    assert!(widgets::list(&pool, board).await?.is_empty());
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM questions_all")
        .fetch_one(&pool)
        .await?;
    assert_eq!(count, 0);

    let fresh = access_revision(&pool).await?;
    let card = input.create_on(&pool, &source, None, fresh).await?;
    input.sql_query = "SELECT 2".into();
    input.width = 6;
    assert!(matches!(
        widgets::update_at(&pool, card.id, &input, old).await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    assert!(matches!(
        widgets::delete_at(&pool, card.id, old).await,
        Err(StoreError::Conflict)
    ));
    let unchanged = widgets::get(&pool, card.id).await?.widget;
    assert_eq!(
        (unchanged.sql_query.as_str(), unchanged.width),
        ("SELECT 1", 3)
    );
    let updated = widgets::update_at(&pool, card.id, &input, access_revision(&pool).await?).await?;
    assert_eq!((updated.sql_query.as_str(), updated.width), ("SELECT 2", 6));
    widgets::delete_at(&pool, card.id, access_revision(&pool).await?).await?;
    assert!(widgets::list(&pool, board).await?.is_empty());
    Ok(())
}

#[tokio::test]
async fn placement_checks_before_copying_filters_or_moving_the_card() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let folder = common::folder(&pool, "Folder").await?;
    let board = common::dashboard(&pool, folder.id).await?;
    let input = QuestionInput {
        folder_id: folder.id,
        project_id: common::project(&pool, "sales").await?.id,
        title: "Sales".into(),
        chart_type: ChartType::Kpi,
        sql_query: "SELECT 1".into(),
        builder: None,
        rows_sql: None,
        visual_config: VisualConfig::default(),
        filters: vec![DashboardFilter {
            name: "city".into(),
            label: "City".into(),
            kind: FilterKind::Text,
            multiple: false,
            allowed_values: vec![],
            default_values: vec![],
            values_query: None,
            range_to: None,
            depends_on: None,
        }],
    };
    let question = questions::create(&pool, &input).await?;
    let target = dashboards::get(&pool, board).await?;
    let mut place = WidgetInput::placing(question.id, None, 0, 3, 1);
    let old = access_revision(&pool).await?;
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(question.project_id)
        .execute(&pool)
        .await?;
    assert!(matches!(
        question
            .place_on(&pool, &target, &place, old, |_| true)
            .await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    assert!(widgets::list(&pool, board).await?.is_empty());
    assert!(dashboards::get(&pool, board).await?.filters.is_empty());

    let fresh = access_revision(&pool).await?;
    let card = question
        .place_on(&pool, &target, &place, fresh, |_| true)
        .await?;
    assert_eq!(
        dashboards::get(&pool, board).await?.filters,
        question.filters
    );
    place.width = 6;
    assert!(matches!(
        widgets::update_at(&pool, card.id, &place, old).await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    assert_eq!(widgets::get(&pool, card.id).await?.widget.width, 3);
    let moved = widgets::update_at(&pool, card.id, &place, access_revision(&pool).await?).await?;
    assert_eq!(moved.width, 6);
    widgets::delete_at(&pool, card.id, access_revision(&pool).await?).await?;
    assert_eq!(questions::get(&pool, question.id).await?.title, "Sales");
    Ok(())
}
