mod common;

use bi_store::StoreError;
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, QuerySource, QueryStatus};
use bi_store::repos::query_logs::{self, GroupKey, LogFilter, NewQueryLog};
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;
use sqlx::types::chrono::NaiveDateTime;

fn log(project_id: i64, status: QueryStatus) -> NewQueryLog {
    NewQueryLog {
        user_id: None,
        project_id,
        widget_id: None,
        source: QuerySource::Explorer,
        duration_ms: 12,
        row_count: 3,
        status,
        error_code: None,
    }
}

async fn statuses(pool: &SqlitePool) -> common::TestResult<Vec<String>> {
    Ok(
        sqlx::query_scalar("SELECT status FROM query_logs ORDER BY id")
            .fetch_all(pool)
            .await?,
    )
}

#[tokio::test]
async fn inserts_a_row_for_every_status_and_source() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    let all = [
        (QueryStatus::Ok, QuerySource::Dashboard),
        (QueryStatus::Error, QuerySource::Explorer),
        (QueryStatus::Timeout, QuerySource::Editor),
        (QueryStatus::Blocked, QuerySource::Export),
        (QueryStatus::Truncated, QuerySource::Dashboard),
        (QueryStatus::Ok, QuerySource::Drill),
        (QueryStatus::Ok, QuerySource::Public),
    ];
    for (status, source) in all {
        let mut entry = log(project.id, status);
        entry.user_id = Some(user.id);
        entry.source = source;
        entry.error_code = (status != QueryStatus::Ok).then_some("query_timeout");
        query_logs::insert(&pool, &entry).await.unwrap();
    }

    assert_eq!(
        statuses(&pool).await.unwrap(),
        ["ok", "error", "timeout", "blocked", "truncated", "ok", "ok"]
    );
    let sources: Vec<String> = sqlx::query_scalar("SELECT source FROM query_logs ORDER BY id")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(
        sources,
        [
            "dashboard",
            "explorer",
            "editor",
            "export",
            "dashboard",
            "drill",
            "public"
        ]
    );
    let (user_id, rows, ms, code): (Option<i64>, i64, i64, Option<String>) = sqlx::query_as(
        "SELECT user_id, row_count, duration_ms, error_code FROM query_logs ORDER BY id LIMIT 1",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!((user_id, rows, ms, code), (Some(user.id), 3, 12, None));
}

#[tokio::test]
async fn deleting_the_widget_keeps_the_row() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let folder = common::folder(&pool, "F").await.unwrap();
    let dashboard = common::dashboard(&pool, folder.id).await.unwrap();
    let widget = widgets::create(
        &pool,
        dashboard,
        &WidgetInput {
            builder: None,
            title: "W".to_owned(),
            chart_type: ChartType::Table,
            sql_query: "SELECT 1".to_owned(),
            visual_config: VisualConfig {
                x: None,
                y: vec![],
                money: vec![],
                ..Default::default()
            },
            position: 0,
            width: 2,
            height: 2,
            project_id: None,
            tab_id: None,
            body: None,
            rows_sql: None,
        },
    )
    .await
    .unwrap();
    let mut entry = log(project.id, QueryStatus::Ok);
    entry.widget_id = Some(widget.id);
    query_logs::insert(&pool, &entry).await.unwrap();

    widgets::delete(&pool, widget.id).await.unwrap();
    let widget_ids: Vec<Option<i64>> = sqlx::query_scalar("SELECT widget_id FROM query_logs")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(widget_ids, [None]);
}

#[tokio::test]
async fn missing_project_is_not_found() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let err = query_logs::insert(&pool, &log(999, QueryStatus::Ok))
        .await
        .unwrap_err();
    assert!(matches!(err, StoreError::NotFound));
    assert!(statuses(&pool).await.unwrap().is_empty());
}

/// `count` cards on one dashboard, for the group limit.
async fn many_cards(
    pool: &SqlitePool,
    project_id: i64,
    count: i64,
) -> common::TestResult<Vec<i64>> {
    let folder = common::folder(pool, "F").await?;
    let dashboard = common::dashboard(pool, folder.id).await?;
    let ids = sqlx::query_scalar(
        "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?) \
         INSERT INTO widgets (dashboard_id, title, chart_type, sql_query, visual_config_json, \
         position, width, height, project_id) \
         SELECT ?, 'c' || i, 'table', 'SELECT 1', '{}', i, 1, 1, ? FROM n RETURNING id",
    )
    .bind(count)
    .bind(dashboard)
    .bind(project_id)
    .fetch_all(pool)
    .await?;
    Ok(ids)
}

#[tokio::test]
async fn at_most_five_hundred_groups_keeping_those_that_may_need_attention() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let cards = many_cards(&pool, project.id, 520).await.unwrap();
    for card in &cards {
        let mut entry = log(project.id, QueryStatus::Ok);
        entry.widget_id = Some(*card);
        query_logs::insert(&pool, &entry).await.unwrap();
    }
    // The last card is the oldest by time, and the only one that failed.
    let broken = cards[519];
    sqlx::query(
        "UPDATE query_logs SET status = 'error', \
         created_at = datetime('now', '-1 day') WHERE widget_id = ?",
    )
    .bind(broken)
    .execute(&pool)
    .await
    .unwrap();

    let filter = LogFilter::since(NaiveDateTime::default());
    let overview = query_logs::overview(&pool, &filter).await.unwrap();
    assert_eq!(overview.groups.len(), 500);
    assert_eq!(overview.groups[0].figures.key, GroupKey::Card(broken));
}
