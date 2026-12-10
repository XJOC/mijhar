//! The names the team wrote for tables and columns in Metabase move into the
//! database, and a name the database already has stays as it is.

mod common;

use std::path::Path;
use std::process::Command;

use bi_store::repos::schema_labels::{self, ColumnLabel};
use common::{TestResult, create_project, stdout};

fn import(db: &Path, extra: &[&str]) -> std::io::Result<std::process::Output> {
    Command::new(env!("CARGO_BIN_EXE_metabase-import"))
        .arg("--export")
        .arg(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/builder"))
        .arg("--db")
        .arg(db)
        .args(["--map", "2=shop"])
        .args(extra)
        .output()
}

fn column(name: &str, label: &str) -> ColumnLabel {
    ColumnLabel {
        name: name.to_owned(),
        label: label.to_owned(),
    }
}

#[tokio::test]
async fn names_move_without_replacing_the_projects_own_and_a_second_run_changes_nothing()
-> TestResult<()> {
    let dir = tempfile::tempdir()?;
    let db = dir.path().join("mijhar.db");
    let pool = bi_store::db::open(&db).await?;
    let project = create_project(&pool, "shop").await?;
    schema_labels::replace_table(&pool, project.id, "orders", Some("Mine"), &[]).await?;

    // Eight names are looked at: two tables and the columns the export
    // holds. Three are written by the team, one of them over 60 characters;
    // the orders table already has a name here.
    let trial = stdout(import(&db, &[]))?;
    for line in [
        "## أسماء الجداول والأعمدة",
        "* جداول وأعمدة فُحصت أسماؤها: 8\n",
        "* أسماء كتبها فريقكم في Metabase ونُقلت: 3\n",
        "  * منها مقصوصة إلى 60 حرفاً: 1\n",
        "* أسماء لم تُنقل لأن للقاعدة اسماً لها من قبل: 1\n",
        "(طويلة أو فوق الحد): 0\n",
    ] {
        assert!(trial.contains(line), "{line}\n{trial}");
    }
    let before = schema_labels::list(&pool, project.id).await?;
    assert_eq!(before.len(), 1, "a dry run wrote names");

    stdout(import(&db, &["--apply"]))?;
    let held = schema_labels::list(&pool, project.id).await?;
    let shown: Vec<_> = held
        .iter()
        .map(|t| (t.name.as_str(), t.label.as_deref(), t.columns.clone()))
        .collect();
    let cut = "ا".repeat(60);
    let expected = vec![
        ("customers", None, vec![column("region", "منطقة العميل")]),
        (
            "orders",
            Some("Mine"),
            vec![column("status", "حالة الطلب"), column("total", &cut)],
        ),
    ];
    assert_eq!(shown, expected);

    let again = stdout(import(&db, &["--apply"]))?;
    assert!(
        again.contains("* أسماء كتبها فريقكم في Metabase ونُقلت: 0\n"),
        "{again}"
    );
    assert!(
        again.contains("* أسماء لم تُنقل لأن للقاعدة اسماً لها من قبل: 4\n"),
        "{again}"
    );
    assert_eq!(schema_labels::list(&pool, project.id).await?, held);
    Ok(())
}
