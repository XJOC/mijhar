//! Previewing an import can be the first time a new Mijhar opens an older store.

mod common;

use std::fs;
use std::io;
use std::path::Path;
use std::process::{Command, Output};

use common::{TestResult, stdout};
use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection};
use tempfile::TempDir;

static MIGRATOR: Migrator = sqlx::migrate!("../../crates/bi-store/migrations");

async fn sample() -> TestResult<TempDir> {
    let dir = tempfile::tempdir()?;
    let path = dir.path();
    let mut conn = SqliteConnectOptions::new()
        .filename(path.join("mijhar.db"))
        .create_if_missing(true)
        .connect()
        .await?;
    MIGRATOR.run_to(29, &mut conn).await?;
    let version: i64 = sqlx::query_scalar("SELECT max(version) FROM _sqlx_migrations")
        .fetch_one(&mut conn)
        .await?;
    assert_eq!(version, 29);
    conn.close().await?;

    fs::write(
        path.join("databases.json"),
        r#"[{"id":2,"name":"Shop","engine":"mysql","host":"shop.example.test",
             "dbname":"shop","user":"reader","ssl":false,"tunnel":false}]"#,
    )?;
    fs::write(
        path.join("cards.json"),
        r#"[{"id":7,"name":"Total","database_id":2,"display":"table",
             "dataset_query":{"type":"native","native":{"query":"SELECT 1 AS total"}}}]"#,
    )?;
    fs::create_dir(path.join("dashboards"))?;
    fs::write(
        path.join("dashboards/3.json"),
        r#"{"id":3,"name":"Sales","dashcards":[{"card_id":7,"size_x":12,"size_y":6}]}"#,
    )?;
    Ok(dir)
}

fn import(path: &Path, args: &[&str]) -> io::Result<Output> {
    Command::new(env!("CARGO_BIN_EXE_metabase-import"))
        .arg("--export")
        .arg(path)
        .arg("--db")
        .arg(path.join("mijhar.db"))
        .args(args)
        .output()
}

async fn check_store(path: &Path, expected: i64) -> TestResult<()> {
    // db::open would apply the migration itself and hide a missed upgrade.
    let mut conn = SqliteConnectOptions::new()
        .filename(path.join("mijhar.db"))
        .read_only(true)
        .connect()
        .await?;
    let migrated: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM _sqlx_migrations WHERE version = 30 AND success)",
    )
    .fetch_one(&mut conn)
    .await?;
    assert!(migrated);
    let counts: (i64, i64, i64, i64, i64) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM projects), (SELECT count(*) FROM folders),
                (SELECT count(*) FROM questions_all), (SELECT count(*) FROM dashboards_all),
                (SELECT count(*) FROM widgets)",
    )
    .fetch_one(&mut conn)
    .await?;
    assert_eq!(counts, (expected, expected, expected, expected, expected));
    conn.close().await?;
    Ok(())
}

#[test]
fn help_distinguishes_imported_content_from_migrations() -> TestResult<()> {
    let help = stdout(
        Command::new(env!("CARGO_BIN_EXE_metabase-import"))
            .arg("--help")
            .output(),
    )?;
    assert!(help.contains("Only --apply saves imported content"));
    assert!(help.contains("Even a preview applies pending migrations"));
    Ok(())
}

#[tokio::test]
async fn preview_upgrades_the_store_but_only_apply_saves_the_import() -> TestResult<()> {
    let dir = sample().await?;
    let preview = stdout(import(dir.path(), &[]))?;
    assert!(preview.contains("الترحيلات المعلّقة"));
    assert!(preview.contains("* لوحات جديدة: 1"));
    assert!(preview.contains("* أسئلة محفوظة جديدة: 1"));
    check_store(dir.path(), 0).await?;

    stdout(import(dir.path(), &["--apply"]))?;
    check_store(dir.path(), 1).await
}

#[tokio::test]
async fn even_a_dry_run_with_an_unknown_destination_can_upgrade_the_store() -> TestResult<()> {
    let dir = sample().await?;
    let output = import(dir.path(), &["--dry-run", "--map", "2=missing-shop"])?;
    assert!(!output.status.success());
    assert!(String::from_utf8_lossy(&output.stderr).contains("missing-shop"));
    check_store(dir.path(), 0).await
}
