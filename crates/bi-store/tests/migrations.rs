//! Upgrading a database that an earlier schema wrote, through `db::open` as
//! the server does when it starts.

mod common;

use std::path::Path;

use bi_store::models::{ChartType, Layout};
use bi_store::repos::{dashboards, widgets};
use sqlx::error::ErrorKind;
use sqlx::migrate::Migrator;
use sqlx::sqlite::{SqliteConnectOptions, SqliteQueryResult};
use sqlx::{ConnectOptions, Connection, SqlitePool};
use tempfile::TempDir;

// The same files `db::open` embeds, so what runs here counts as applied
// when it opens the database.
static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

/// A database at `001_init.sql` with one dashboard holding a `kpi` widget
/// (id 1) and a `line` widget (id 2), upgraded by `db::open`.
async fn upgraded_from_first_schema() -> common::TestResult<(TempDir, SqlitePool)> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    write_first_schema(&path).await?;
    let pool = bi_store::db::open(&path).await?;
    Ok((dir, pool))
}

async fn write_first_schema(path: &Path) -> common::TestResult<()> {
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .connect()
        .await?;
    MIGRATOR.run_to(1, &mut conn).await?;
    sqlx::raw_sql(
        "INSERT INTO projects (name, slug, env_url_key, db_name) VALUES ('p', 'p', 'P_URL', 'p');
         INSERT INTO folders (project_id, name) VALUES (1, 'f');
         INSERT INTO dashboards (folder_id, title) VALUES (1, 'd');
         INSERT INTO widgets (dashboard_id, title, chart_type, sql_query, visual_config_json)
             VALUES (1, 'count', 'kpi', 'SELECT 1', '{\"x\":null,\"y\":[]}'),
                    (1, 'daily', 'line', 'SELECT 1', '{\"x\":null,\"y\":[]}');",
    )
    .execute(&mut conn)
    .await?;
    conn.close().await?;
    Ok(())
}

fn check_failed(result: Result<SqliteQueryResult, sqlx::Error>) -> bool {
    matches!(result, Err(sqlx::Error::Database(db)) if db.kind() == ErrorKind::CheckViolation)
}

#[tokio::test]
async fn kpi_widgets_get_one_row_and_dashboards_are_seamed() {
    let (_dir, pool) = upgraded_from_first_schema().await.unwrap();

    assert_eq!(
        dashboards::get(&pool, 1).await.unwrap().layout,
        Layout::Seamed
    );
    let sizes: Vec<_> = widgets::list(&pool, 1)
        .await
        .unwrap()
        .iter()
        .map(|w| (w.chart_type, w.height))
        .collect();
    assert_eq!(sizes, [(ChartType::Kpi, 1), (ChartType::Line, 2)]);
}

#[tokio::test]
async fn the_checks_reject_values_outside_their_range() {
    let (_dir, pool) = upgraded_from_first_schema().await.unwrap();

    for height in [0, 4] {
        let result = sqlx::query("UPDATE widgets SET height = ? WHERE id = 2")
            .bind(height)
            .execute(&pool)
            .await;
        assert!(check_failed(result), "height {height}");
    }
    let result = sqlx::query("UPDATE dashboards SET layout = 'grid' WHERE id = 1")
        .execute(&pool)
        .await;
    assert!(check_failed(result));
    assert_eq!(widgets::list(&pool, 1).await.unwrap()[1].height, 2);

    // The ends of each range still pass.
    for height in [1, 3] {
        sqlx::query("UPDATE widgets SET height = ? WHERE id = 2")
            .bind(height)
            .execute(&pool)
            .await
            .unwrap();
    }
    sqlx::query("UPDATE dashboards SET layout = 'spaced' WHERE id = 1")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        dashboards::get(&pool, 1).await.unwrap().layout,
        Layout::Spaced
    );
}
