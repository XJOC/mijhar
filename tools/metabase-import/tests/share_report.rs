//! The report lines for what Metabase shared and clicked: public links,
//! embedding, clicks that go somewhere, and SQL cards with no rows source.
//! The tool creates no public link whatever the export says.

mod common;

use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use common::{TestResult, create_project, stdout};
use sqlx::SqlitePool;
use tempfile::TempDir;

fn fixture(name: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures")
        .join(name)
}

fn run(export: &Path, db: &Path, extra: &[&str]) -> io::Result<Output> {
    Command::new(env!("CARGO_BIN_EXE_metabase-import"))
        .arg("--export")
        .arg(export)
        .arg("--db")
        .arg(db)
        .args(["--map", "2=shop"])
        .args(extra)
        .output()
}

/// The report of the fixture, with the database it ran against; the folder
/// must outlive the pool.
async fn report(name: &str, extra: &[&str]) -> TestResult<(String, TempDir, SqlitePool)> {
    let dir = tempfile::tempdir()?;
    let db = dir.path().join("mijhar.db");
    let pool = bi_store::db::open(&db).await?;
    create_project(&pool, "shop").await?;
    let text = stdout(run(&fixture(name), &db, extra))?;
    Ok((text, dir, pool))
}

#[tokio::test]
async fn the_report_names_public_links_clicks_and_cards_without_rows() {
    let (text, _dir, _pool) = report("share", &[]).await.unwrap();
    let section = text
        .split("## المشاركة والنقر")
        .nth(1)
        .and_then(|rest| rest.split("\n## ").next())
        .unwrap();
    assert!(section.contains("* لوحات كان لها رابط عام في Metabase: 1\n  * «Public board»"));
    assert!(!section.contains("«Private board»"));
    assert!(section.contains("* لوحات فعّلت التضمين: 1\n"));
    assert_eq!(section.matches("لا تُنقل.").count(), 1, "{section}");
    assert!(section.contains("وصلاحيات التنزيل في Metabase لا تُنقل."));
    assert!(section.contains("ولا يُنقل: 2\n"), "{section}");
    // The title the dashboard gave, then the question's own name.
    assert!(section.contains("  * «Sales this week» في لوحة «Public board»\n"));
    assert!(section.contains("  * «Orders by city» في لوحة «Public board»\n"));
    assert!(!section.contains("«Plain card»"));
    assert!(
        section.contains("* أسئلة SQL بلا مصدر صفوف: 3."),
        "{section}"
    );
}

#[tokio::test]
async fn an_export_without_the_new_fields_reads_and_counts_zero() {
    let (text, _dir, _pool) = report("share-old", &[]).await.unwrap();
    assert!(
        text.contains("* لوحات كان لها رابط عام في Metabase: 0\n"),
        "{text}"
    );
    assert!(text.contains("* لوحات فعّلت التضمين: 0\n"));
    // A click that goes somewhere is read from the dashboard card, which an
    // older export has too.
    assert!(text.contains("ولا يُنقل: 2\n"));
}

#[tokio::test]
async fn the_tool_creates_no_public_link() {
    let (text, _dir, pool) = report("share", &["--apply"]).await.unwrap();
    assert!(text.contains("الوضع: كتابة"), "{text}");
    let links: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM public_links")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(links, 0);
    let dashboards: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM dashboards")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(dashboards, 2);
}
