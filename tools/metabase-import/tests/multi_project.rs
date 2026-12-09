//! A Metabase dashboard whose cards read more than one database.

mod common;

use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use bi_store::json_fields::{DashboardFilter, FilterKind};
use bi_store::models::Project;
use bi_store::repos::{dashboards, folders, widgets};
use common::{TestResult, create_project, stdout};
use sqlx::SqlitePool;
use tempfile::TempDir;

/// Cards from Metabase databases 2 and 3, mapped to shop and crm, and one
/// from database 9, which has no `--map`.
fn mixed_export() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/mixed")
}

fn import(db: &Path, extra: &[&str]) -> io::Result<Output> {
    Command::new(env!("CARGO_BIN_EXE_metabase-import"))
        .arg("--export")
        .arg(mixed_export())
        .arg("--db")
        .arg(db)
        .args(["--map", "2=shop", "--map", "3=crm"])
        .args(extra)
        .output()
}

/// crm is created first, so the lower project id never decides a tie.
async fn setup() -> TestResult<(TempDir, PathBuf, SqlitePool, Project, Project)> {
    let dir = tempfile::tempdir()?;
    let db = dir.path().join("mijhar.db");
    let pool = bi_store::db::open(&db).await?;
    let crm = create_project(&pool, "crm").await?;
    let shop = create_project(&pool, "shop").await?;
    Ok((dir, db, pool, crm, shop))
}

/// Each dashboard in the project's folders, then each of its widgets with
/// the project stored for it.
async fn written(pool: &SqlitePool, project_id: i64) -> TestResult<Vec<(String, Option<i64>)>> {
    let mut out = Vec::new();
    for folder in folders::list(pool, project_id).await? {
        for summary in dashboards::list(pool, folder.id).await? {
            out.push((format!("{} / {}", folder.name, summary.title), None));
            for widget in widgets::list(pool, summary.id).await? {
                out.push((format!("  {}", widget.title), widget.project_id));
            }
        }
    }
    Ok(out)
}

#[tokio::test]
async fn a_dry_run_reports_mixed_dashboards_and_writes_nothing() {
    let (_dir, db, pool, crm, shop) = setup().await.unwrap();
    let text = stdout(import(&db, &[])).unwrap();

    assert!(folders::list(&pool, shop.id).await.unwrap().is_empty());
    assert!(folders::list(&pool, crm.id).await.unwrap().is_empty());
    for line in [
        "* لوحات جديدة: 2\n",
        "* لوحات مشتركة بين أكثر من مشروع: 2\n",
        "* لوحات لم تُنقل: 0\n",
        "* بطاقات جديدة: 5\n",
        "* بطاقات لم تُنقل: 1\n",
        "  * «Sales» في المشروع shop\n",
        "«Mixed» (رقم 1) إلى المشروع shop، المجلد «Sales». البطاقات: 3، والفلاتر: 2\n  \
         * بطاقاتها من كل مشروع: shop 2، crm 1\n",
        "«Tie» (رقم 2) إلى المشروع shop، المجلد «Sales». البطاقات: 2، والفلاتر: 0\n  \
         * بطاقاتها من كل مشروع: shop 1، crm 1\n",
        "* بطاقة رقم 5 «Site visits» في لوحة «Mixed»: قاعدتها في Metabase رقم 9، ولا خيار --map لها",
    ] {
        assert!(text.contains(line), "missing {line:?} in:\n{text}");
    }
    assert!(!text.contains("بطاقاتها من أكثر من مشروع"), "{text}");
    assert!(!text.contains("في المشروع crm"), "{text}");
}

#[tokio::test]
async fn apply_writes_a_mixed_dashboard_into_the_project_with_most_cards() {
    let (_dir, db, pool, crm, shop) = setup().await.unwrap();
    stdout(import(&db, &["--apply"])).unwrap();

    assert!(folders::list(&pool, crm.id).await.unwrap().is_empty());
    // Cards that read shop, the dashboard's project, store no project.
    let expected = [
        ("Sales / Mixed", None),
        ("  New leads", Some(crm.id)),
        ("  Shop orders", None),
        ("  Shop revenue", None),
        ("Sales / Tie", None),
        ("  Open deals", Some(crm.id)),
        ("  Shop revenue", None),
    ];
    let got = written(&pool, shop.id).await.unwrap();
    let got: Vec<_> = got.iter().map(|(line, p)| (line.as_str(), *p)).collect();
    assert_eq!(got, expected);

    // Filters come from the cards of both projects, in grid order.
    let folder = &folders::list(&pool, shop.id).await.unwrap()[0];
    let mixed = &dashboards::list(&pool, folder.id).await.unwrap()[0];
    let dashboard = dashboards::get(&pool, mixed.id).await.unwrap();
    let filter = |name: &str, label: &str, kind| DashboardFilter {
        name: name.to_owned(),
        label: label.to_owned(),
        kind,
        multiple: false,
        allowed_values: vec![],
        values_query: None,
        range_to: None,
    };
    assert_eq!(
        dashboard.filters,
        [
            filter("since", "Since", FilterKind::Date),
            filter("status", "Status", FilterKind::Text),
        ]
    );

    let second = stdout(import(&db, &["--apply"])).unwrap();
    assert!(second.contains("* لوحات جديدة: 0\n"), "{second}");
    assert!(
        second.contains("* لوحات موجودة من قبل (تُخطّيت): 2\n"),
        "{second}"
    );
    let again = written(&pool, shop.id).await.unwrap();
    assert_eq!(again.len(), expected.len());
}
