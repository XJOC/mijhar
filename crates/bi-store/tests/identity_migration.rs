//! `013_identity_querylog.sql`: the logos table and the indexes of the query
//! log. Its number is under `014_split.sql`, which was released first, so an
//! installed database takes it after the split and a new one before it.

mod common;

use std::path::{Path, PathBuf};

use sqlx::migrate::{Migration, Migrator};
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection, SqlitePool};
use tempfile::TempDir;

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

const IDENTITY: i64 = 13;
const SPLIT: i64 = 14;

/// Runs of a user and of nobody, on a schema of either side of the split.
const ROWS: &str = "
INSERT INTO projects (name, slug, env_url_key, db_name) VALUES ('p', 'p', 'P_URL', 'p');
INSERT INTO users (id, email, name, role) VALUES (1, 'a@x.com', '', 'viewer');
INSERT INTO query_logs (user_id, project_id, source, duration_ms, status) VALUES
    (1, 1, 'dashboard', 5, 'ok'), (NULL, 1, 'explorer', 6, 'error');
";

const INDEXES: [&str; 3] = [
    "idx_query_logs_project",
    "idx_query_logs_user",
    "idx_query_logs_widget",
];

/// A database written by `migrator`, up to `version`, holding `ROWS`.
async fn write(migrator: &Migrator, version: i64) -> common::TestResult<(TempDir, PathBuf)> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    let mut conn = connect(&path).await?;
    migrator.run_to(version, &mut conn).await?;
    sqlx::raw_sql(ROWS).execute(&mut conn).await?;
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

/// A logo of `len` bytes in the `light` slot.
async fn save_logo(pool: &SqlitePool, len: i64) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO brand_logos (slot, mime, bytes, width, height, hash) \
         VALUES ('light', 'image/png', zeroblob(?), 1, 1, ?) \
         ON CONFLICT (slot) DO UPDATE SET bytes = excluded.bytes",
    )
    .bind(len)
    .bind("0".repeat(64))
    .execute(pool)
    .await?;
    Ok(())
}

/// What the migration promises about a database that already holds runs.
async fn assert_taken(pool: &SqlitePool) -> common::TestResult<()> {
    let indexes: Vec<String> = sqlx::query_scalar(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'query_logs' \
         AND name != 'idx_query_logs_created' ORDER BY name",
    )
    .fetch_all(pool)
    .await?;
    assert_eq!(indexes, INDEXES);
    let broken = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(pool)
        .await?;
    assert_eq!(broken.len(), 0);
    let runs: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM query_logs")
        .fetch_one(pool)
        .await?;
    assert_eq!(runs, 2);
    save_logo(pool, 524_288).await?;
    assert!(save_logo(pool, 524_289).await.is_err());
    assert!(save_logo(pool, 0).await.is_err());
    Ok(())
}

#[tokio::test]
async fn the_database_before_it_takes_it_with_its_runs() {
    let (_dir, path) = write(&MIGRATOR, IDENTITY - 1).await.unwrap();
    let mut conn = connect(&path).await.unwrap();
    MIGRATOR.run_to(IDENTITY, &mut conn).await.unwrap();
    conn.close().await.unwrap();

    let pool = bi_store::db::open(&path).await.unwrap();
    assert_taken(&pool).await.unwrap();
}

#[tokio::test]
async fn a_database_already_split_takes_it_afterwards() {
    let installed: Vec<Migration> = MIGRATOR
        .iter()
        .filter(|migration| migration.version != IDENTITY)
        .cloned()
        .collect();
    let (_dir, path) = write(&Migrator::with_migrations(installed), SPLIT)
        .await
        .unwrap();

    let pool = bi_store::db::open(&path).await.unwrap();
    let applied: Vec<i64> =
        sqlx::query_scalar("SELECT version FROM _sqlx_migrations ORDER BY version")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert!(applied.contains(&IDENTITY) && applied.contains(&SPLIT));
    assert_taken(&pool).await.unwrap();
}
