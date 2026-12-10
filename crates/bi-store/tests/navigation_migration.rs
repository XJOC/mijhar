//! The navigation tables (`010_navigation.sql`) on a database that the
//! alerts schema wrote, upgraded through `db::open` as the server does.

mod common;

use std::path::Path;

use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection, SqlitePool};
use tempfile::TempDir;

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

/// A database at `009_alerts_reports.sql` with two users and two dashboards,
/// upgraded by `db::open`.
async fn upgraded_from_alerts() -> common::TestResult<(TempDir, SqlitePool)> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    write_schema(&path).await?;
    let pool = bi_store::db::open(&path).await?;
    Ok((dir, pool))
}

async fn write_schema(path: &Path) -> common::TestResult<()> {
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .connect()
        .await?;
    MIGRATOR.run_to(9, &mut conn).await?;
    sqlx::raw_sql(
        "INSERT INTO projects (name, slug, env_url_key, db_name) VALUES ('p', 'p', 'P_URL', 'p');
         INSERT INTO folders (project_id, name) VALUES (1, 'f');
         INSERT INTO dashboards (folder_id, title) VALUES (1, 'one'), (1, 'two');
         INSERT INTO users (email, name, role) VALUES ('a@x.com', 'a', 'admin'), ('b@x.com', 'b', 'viewer');",
    )
    .execute(&mut conn)
    .await?;
    conn.close().await?;
    Ok(())
}

async fn count(pool: &SqlitePool, sql: &str) -> common::TestResult<i64> {
    Ok(sqlx::query_scalar(sqlx::AssertSqlSafe(sql.to_owned()))
        .fetch_one(pool)
        .await?)
}

#[tokio::test]
async fn the_board_layout_starts_as_seamed_and_keys_are_unique() {
    let (_dir, pool) = upgraded_from_alerts().await.unwrap();
    let value: String =
        sqlx::query_scalar("SELECT value FROM app_settings WHERE key = 'board_layout'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(value, "seamed");
    let again = sqlx::query("INSERT INTO app_settings (key, value) VALUES ('board_layout', 'x')")
        .execute(&pool)
        .await;
    assert!(again.is_err());
    // The old column stays, with its old values, and nothing else is lost.
    assert_eq!(
        count(&pool, "SELECT COUNT(*) FROM dashboards")
            .await
            .unwrap(),
        2
    );
    assert_eq!(count(&pool, "SELECT COUNT(*) FROM users").await.unwrap(), 2);
}

#[tokio::test]
async fn deleting_a_user_or_a_dashboard_deletes_what_points_at_it() {
    let (_dir, pool) = upgraded_from_alerts().await.unwrap();
    sqlx::raw_sql(
        "INSERT INTO favorites (user_id, dashboard_id) VALUES (1, 1), (1, 2), (2, 1);
         INSERT INTO recent_views (user_id, kind, target) VALUES
             (1, 'dashboard', '1'), (1, 'table', '1/orders'), (2, 'dashboard', '2');",
    )
    .execute(&pool)
    .await
    .unwrap();

    sqlx::query("DELETE FROM dashboards_all WHERE id = 2")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        count(&pool, "SELECT COUNT(*) FROM favorites")
            .await
            .unwrap(),
        2
    );
    // A view names its target by text with no key, so the row stays until read.
    assert_eq!(
        count(&pool, "SELECT COUNT(*) FROM recent_views")
            .await
            .unwrap(),
        3
    );

    sqlx::raw_sql("DELETE FROM users WHERE id = 1")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        count(&pool, "SELECT COUNT(*) FROM favorites")
            .await
            .unwrap(),
        1
    );
    assert_eq!(
        count(&pool, "SELECT COUNT(*) FROM recent_views")
            .await
            .unwrap(),
        1
    );

    let broken = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert!(broken.is_empty());
}

#[tokio::test]
async fn the_view_checks_hold_kind_and_target_to_their_shape() {
    let (_dir, pool) = upgraded_from_alerts().await.unwrap();
    let insert = |kind: &'static str, target: String| {
        let pool = pool.clone();
        async move {
            sqlx::query("INSERT INTO recent_views (user_id, kind, target) VALUES (1, ?, ?)")
                .bind(kind)
                .bind(target)
                .execute(&pool)
                .await
        }
    };
    assert!(insert("card", "1".to_owned()).await.is_err());
    assert!(insert("dashboard", String::new()).await.is_err());
    assert!(insert("dashboard", "x".repeat(201)).await.is_err());
    insert("dashboard", "x".repeat(200)).await.unwrap();
    insert("table", "1/orders".to_owned()).await.unwrap();
}
