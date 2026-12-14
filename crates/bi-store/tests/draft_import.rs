mod common;

use bi_store::StoreError;
use bi_store::models::ChartType;
use bi_store::repos::dashboards::DashboardInput;
use bi_store::repos::draft_import::{DraftCard, save};
use bi_store::repos::questions::QuestionInput;
use bi_store::repos::trash;
use sqlx::SqlitePool;

async fn inputs(pool: &SqlitePool) -> common::TestResult<(i64, DashboardInput, Vec<DraftCard>)> {
    let user = common::viewer(pool, "draft@example.com").await?;
    let folder_id = common::folder(pool, "Retail").await?.id;
    let project_id = common::project(pool, "orders").await?.id;
    let dashboard = DashboardInput {
        title: "Overview".into(),
        description: String::new(),
        filters: vec![],
    };
    let cards = [6, 18]
        .into_iter()
        .zip(0..)
        .map(|(width, position)| DraftCard {
            question: QuestionInput {
                folder_id,
                project_id,
                title: format!("Question {position}"),
                chart_type: ChartType::Table,
                sql_query: "SELECT 1".into(),
                builder: None,
                rows_sql: None,
                visual_config: Default::default(),
                filters: vec![],
            },
            position,
            width,
            height: 2,
        })
        .collect();
    Ok((user.id, dashboard, cards))
}

async fn counts(pool: &SqlitePool) -> common::TestResult<(i64, i64, i64, i64)> {
    Ok(sqlx::query_as(
        "SELECT (SELECT COUNT(*) FROM dashboards_all), (SELECT COUNT(*) FROM questions_all), \
         (SELECT COUNT(*) FROM widgets), (SELECT COUNT(*) FROM draft_imports)",
    )
    .fetch_one(pool)
    .await?)
}

#[tokio::test]
async fn concurrent_retries_share_one_result_and_cannot_revive_a_trashed_board()
-> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (user, board, cards) = inputs(&pool).await?;
    let key = "a".repeat(64);
    let attempt = || save(&pool, user, &key, &board, &cards);
    let (first, second) = tokio::try_join!(attempt(), attempt())?;
    assert_eq!(first, second);
    assert_eq!(first.question_ids.len(), 2);
    assert_eq!(counts(&pool).await?, (1, 2, 2, 1));
    trash::trash_dashboard(&pool, first.dashboard_id).await?;
    assert!(matches!(attempt().await, Err(StoreError::Conflict)));
    trash::purge(&pool, trash::Kind::Dashboard, first.dashboard_id).await?;
    assert_eq!(counts(&pool).await?, (0, 2, 0, 0));
    Ok(())
}

#[tokio::test]
async fn failed_last_placement_rolls_back_every_row_before_a_retry() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (user, board, cards) = inputs(&pool).await?;
    sqlx::query(
        "CREATE TRIGGER refuse_second BEFORE INSERT ON widgets WHEN NEW.position = 1 \
                 BEGIN SELECT RAISE(ABORT, 'last placement'); END",
    )
    .execute(&pool)
    .await?;
    let key = "b".repeat(64);
    assert!(save(&pool, user, &key, &board, &cards).await.is_err());
    assert_eq!(counts(&pool).await?, (0, 0, 0, 0));
    sqlx::query("DROP TRIGGER refuse_second")
        .execute(&pool)
        .await?;
    save(&pool, user, &key, &board, &cards).await?;
    assert_eq!(counts(&pool).await?, (1, 2, 2, 1));
    Ok(())
}
