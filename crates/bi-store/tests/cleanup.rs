mod common;

use std::time::Duration;

use bi_store::repos::{cleanup, sessions};
use sqlx::SqlitePool;
use sqlx::types::chrono::Utc;

const HOUR: Duration = Duration::from_secs(3600);

#[tokio::test]
async fn removes_expired_sessions_only() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    let now = Utc::now().naive_utc();
    sessions::create(&pool, "old", user.id, now - HOUR)
        .await
        .unwrap();
    sessions::create(&pool, "new", user.id, now + HOUR)
        .await
        .unwrap();

    assert_eq!(cleanup::delete_expired_sessions(&pool).await.unwrap(), 1);
    let left: Vec<String> = sqlx::query_scalar("SELECT id FROM sessions")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(left, ["new"]);
}

async fn log_at(pool: &SqlitePool, project_id: i64, age: &str) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO query_logs (project_id, source, duration_ms, status, created_at) \
         VALUES (?, 'dashboard', 5, 'ok', datetime('now', ?))",
    )
    .bind(project_id)
    .bind(age)
    .execute(pool)
    .await?;
    Ok(())
}

#[tokio::test]
async fn removes_query_logs_older_than_90_days() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    log_at(&pool, project.id, "-91 days").await.unwrap();
    log_at(&pool, project.id, "-89 days").await.unwrap();

    assert_eq!(cleanup::delete_old_query_logs(&pool).await.unwrap(), 1);
    let left: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM query_logs WHERE created_at > datetime('now', '-90 days')",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM query_logs")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!((left, total), (1, 1));
}
