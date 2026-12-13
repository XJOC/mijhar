//! `012_arrange.sql`, which gives a card its place on the grid. It is numbered
//! under `014_split.sql`, so installed databases take it after the split and
//! new ones before it.

mod common;

use std::path::Path;

use sqlx::migrate::{Migration, Migrator};
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection, SqlitePool};
use tempfile::TempDir;

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

const ARRANGE: i64 = 12;

/// A board whose cards were written out of their reading order.
const ROWS: &str = "
INSERT INTO projects (name, slug, env_url_key, db_name) VALUES ('p', 'p', 'P_URL', 'p');
INSERT INTO folders (id, name) VALUES (1, 'f');
INSERT INTO dashboards (id, folder_id, title) VALUES (1, 1, 'd');
INSERT INTO widgets (id, dashboard_id, title, chart_type, sql_query, visual_config_json, position, width, project_id) VALUES
    (1, 1, 'third', 'kpi', 'SELECT 1', '{\"x\":null,\"y\":[]}', 2, 1, 1),
    (2, 1, 'first', 'table', 'SELECT 1', '{\"x\":null,\"y\":[]}', 0, 4, 1),
    (3, 1, 'second', 'bar', 'SELECT 1', '{\"x\":null,\"y\":[]}', 1, 2, 1);
";

/// The same board on a schema from before the split, where folders belong to
/// a project.
const ROWS_BEFORE_SPLIT: &str = "
INSERT INTO projects (name, slug, env_url_key, db_name) VALUES ('p', 'p', 'P_URL', 'p');
INSERT INTO folders (id, project_id, name) VALUES (1, 1, 'f');
INSERT INTO dashboards (id, folder_id, title) VALUES (1, 1, 'd');
INSERT INTO widgets (id, dashboard_id, title, chart_type, sql_query, visual_config_json, position, width) VALUES
    (1, 1, 'third', 'kpi', 'SELECT 1', '{\"x\":null,\"y\":[]}', 2, 1),
    (2, 1, 'first', 'table', 'SELECT 1', '{\"x\":null,\"y\":[]}', 0, 4),
    (3, 1, 'second', 'bar', 'SELECT 1', '{\"x\":null,\"y\":[]}', 1, 2);
";

/// A database written by `migrator`, up to `version`, holding `rows`.
async fn write(
    migrator: &Migrator,
    version: i64,
    rows: &'static str,
) -> common::TestResult<(TempDir, std::path::PathBuf)> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    let mut conn = connect(&path).await?;
    migrator.run_to(version, &mut conn).await?;
    sqlx::raw_sql(rows).execute(&mut conn).await?;
    conn.close().await?;
    Ok((dir, path))
}

async fn connect(path: &Path) -> common::TestResult<sqlx::SqliteConnection> {
    Ok(SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .connect()
        .await?)
}

async fn versions(pool: &SqlitePool) -> common::TestResult<Vec<i64>> {
    Ok(
        sqlx::query_scalar("SELECT version FROM _sqlx_migrations ORDER BY version")
            .fetch_all(pool)
            .await?,
    )
}

/// (title, col, row) of the cards in reading order.
async fn cards(pool: &SqlitePool) -> common::TestResult<Vec<(String, Option<i64>, Option<i64>)>> {
    Ok(sqlx::query_as(
        "SELECT title, grid_col, grid_row FROM cards WHERE dashboard_id = 1 ORDER BY position, id",
    )
    .fetch_all(pool)
    .await?)
}

async fn broken_keys(pool: &SqlitePool) -> common::TestResult<usize> {
    Ok(sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(pool)
        .await?
        .len())
}

fn unplaced_in_order() -> [(String, Option<i64>, Option<i64>); 3] {
    ["first", "second", "third"].map(|title| (title.to_owned(), None, None))
}

#[tokio::test]
async fn a_board_from_before_keeps_its_order_and_has_no_places() {
    let (_dir, path) = write(&MIGRATOR, ARRANGE - 1, ROWS_BEFORE_SPLIT)
        .await
        .unwrap();
    let pool = bi_store::db::open(&path).await.unwrap();

    assert_eq!(cards(&pool).await.unwrap(), unplaced_in_order());
    assert_eq!(broken_keys(&pool).await.unwrap(), 0);
}

#[tokio::test]
async fn a_database_already_split_takes_the_places_afterwards() {
    let installed: Vec<Migration> = MIGRATOR
        .iter()
        .filter(|migration| migration.version != ARRANGE)
        .cloned()
        .collect();
    let (_dir, path) = write(&Migrator::with_migrations(installed), 14, ROWS)
        .await
        .unwrap();

    let pool = bi_store::db::open(&path).await.unwrap();
    let applied = versions(&pool).await.unwrap();
    assert!(applied.contains(&ARRANGE) && applied.contains(&14));
    assert_eq!(cards(&pool).await.unwrap(), unplaced_in_order());
    assert_eq!(broken_keys(&pool).await.unwrap(), 0);

    let place = |col: i64, row: i64| {
        let pool = pool.clone();
        async move {
            sqlx::query("UPDATE widgets SET grid_col = ?, grid_row = ? WHERE id = 1")
                .bind(col)
                .bind(row)
                .execute(&pool)
                .await
        }
    };
    for (col, row) in [(0, 1), (25, 1), (1, 0), (1, 10_001)] {
        assert!(place(col, row).await.is_err(), "{col} {row}");
    }
    place(24, 10_000).await.unwrap();
}

#[tokio::test]
async fn a_new_database_runs_every_migration_in_order() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let all: Vec<i64> = MIGRATOR.iter().map(|migration| migration.version).collect();
    assert!(all.contains(&ARRANGE) && all.is_sorted());
    assert_eq!(versions(&pool).await.unwrap(), all);
}

#[tokio::test]
async fn quarters_keep_offsets_gaps_order_and_unplaced_cards_on_upgrade() {
    let (_dir, path) = write(&MIGRATOR, 14, ROWS).await.unwrap();
    let mut conn = connect(&path).await.unwrap();
    MIGRATOR.run_to(20, &mut conn).await.unwrap();
    sqlx::query("UPDATE widgets SET grid_col = 5 - width, grid_row = id * 3 WHERE id <> 2")
        .execute(&mut conn)
        .await
        .unwrap();
    conn.close().await.unwrap();
    for _ in 0..2 {
        let pool = bi_store::db::open(&path).await.unwrap();
        let actual: Vec<(i64, i64, Option<i64>, Option<i64>)> =
            sqlx::query_as("SELECT id, width, grid_col, grid_row FROM cards ORDER BY position, id")
                .fetch_all(&pool)
                .await
                .unwrap();
        assert_eq!(
            actual,
            [
                (2, 24, None, None),
                (3, 12, Some(13), Some(9)),
                (1, 6, Some(19), Some(3)),
            ]
        );
        assert_eq!(broken_keys(&pool).await.unwrap(), 0);
        pool.close().await;
    }
}
