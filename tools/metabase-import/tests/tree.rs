//! Metabase's collection tree becomes mijhar's folder tree, whatever
//! database the cards read.
//!
//! `fixtures/tree` has `Marketing / Weekly / Campaigns` (the file lists a
//! child before its parent), an empty collection, a personal and an archived
//! collection each with one below it, and a dashboard in the root one.

mod common;

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use bi_store::repos::folders::{self, FolderInput};
use common::{TestResult, contents, create_project, stdout};
use serde_json::{Value, json};
use sqlx::SqlitePool;
use tempfile::TempDir;

/// Names that must never reach the log, or the report for a collection that
/// is left out.
const PERSONAL_NAME: &str = "Sam Fake's Personal Collection";

const TREE: [&str; 5] = [
    "تحليلاتنا: Overview",
    "Empty:",
    "Marketing: Leads",
    "Marketing / Weekly: Orders",
    "Marketing / Weekly / Campaigns: Spend",
];

fn fixture() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/tree")
}

fn run(export: &Path, db: &Path, extra: &[&str]) -> io::Result<Output> {
    Command::new(env!("CARGO_BIN_EXE_metabase-import"))
        .arg("--export")
        .arg(export)
        .arg("--db")
        .arg(db)
        .args(["--map", "2=shop", "--map", "3=crm"])
        .args(extra)
        .output()
}

async fn setup() -> TestResult<(TempDir, PathBuf, SqlitePool)> {
    let dir = tempfile::tempdir()?;
    let db = dir.path().join("mijhar.db");
    let pool = bi_store::db::open(&db).await?;
    create_project(&pool, "shop").await?;
    create_project(&pool, "crm").await?;
    Ok((dir, db, pool))
}

/// The fixture export in a folder of `dir`, with `collections.json` replaced
/// by `collections`, or removed.
fn export_with(dir: &Path, collections: Option<Value>) -> TestResult<PathBuf> {
    let to = dir.join("export");
    fs::create_dir_all(to.join("dashboards"))?;
    fs::copy(fixture().join("cards.json"), to.join("cards.json"))?;
    for entry in fs::read_dir(fixture().join("dashboards"))? {
        let entry = entry?;
        fs::copy(entry.path(), to.join("dashboards").join(entry.file_name()))?;
    }
    if let Some(collections) = collections {
        fs::write(to.join("collections.json"), collections.to_string())?;
    }
    Ok(to)
}

async fn make_folder(pool: &SqlitePool, parent_id: Option<i64>, name: &str) -> TestResult<i64> {
    let input = FolderInput {
        parent_id,
        name: name.to_owned(),
        sort_order: 0,
    };
    Ok(folders::create(pool, &input).await?.id)
}

fn has_lines(text: &str, lines: &[&str]) {
    for line in lines {
        assert!(text.contains(line), "missing {line:?} in:\n{text}");
    }
}

#[tokio::test]
async fn apply_mirrors_the_collection_tree_across_databases() {
    let (_dir, db, pool) = setup().await.unwrap();
    stdout(run(&fixture(), &db, &["--apply"])).unwrap();
    // `Spend` reads both databases and `Leads` only the second, under one
    // project. The folders of personal and archived collections, and their
    // dashboards, are not there.
    assert_eq!(contents(&pool).await.unwrap(), TREE);
}

#[tokio::test]
async fn a_second_run_creates_no_folder_and_no_dashboard() {
    let (_dir, db, pool) = setup().await.unwrap();
    stdout(run(&fixture(), &db, &["--apply"])).unwrap();
    let again = stdout(run(&fixture(), &db, &["--apply"])).unwrap();

    assert_eq!(contents(&pool).await.unwrap(), TREE);
    has_lines(
        &again,
        &[
            "* مشاريع جديدة: 0، وموجودة من قبل: 3\n",
            "* مجلدات جديدة: 0، وموجودة من قبل: 2\n",
            "* لوحات جديدة: 0\n",
            "* لوحات موجودة من قبل (تُخطّيت): 4\n",
        ],
    );
}

#[tokio::test]
async fn folders_match_by_name_under_the_same_parent() {
    let (_dir, db, pool) = setup().await.unwrap();
    make_folder(&pool, None, "Marketing").await.unwrap();
    // A project of the same name as a nested collection is another folder.
    make_folder(&pool, None, "Weekly").await.unwrap();

    let text = stdout(run(&fixture(), &db, &["--apply"])).unwrap();

    has_lines(
        &text,
        &[
            "* مشاريع جديدة: 2، وموجودة من قبل: 1\n",
            "* مجلدات جديدة: 2، وموجودة من قبل: 0\n",
        ],
    );
    let got = contents(&pool).await.unwrap();
    let mut expected = TREE.to_vec();
    expected.push("Weekly:");
    expected.sort_unstable();
    let mut got: Vec<_> = got.iter().map(String::as_str).collect();
    got.sort_unstable();
    assert_eq!(got, expected);
}

/// A dashboard is known by its title in the folder at the same place, so one
/// the admin moved or renamed is written again where Metabase has it.
#[tokio::test]
async fn a_dashboard_the_admin_moved_or_renamed_is_written_again() {
    let (_dir, db, pool) = setup().await.unwrap();
    stdout(run(&fixture(), &db, &["--apply"])).unwrap();
    let aside = make_folder(&pool, None, "Aside").await.unwrap();
    sqlx::query("UPDATE dashboards_all SET folder_id = ? WHERE title = 'Orders'")
        .bind(aside)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE dashboards_all SET title = 'New name' WHERE title = 'Leads'")
        .execute(&pool)
        .await
        .unwrap();

    let again = stdout(run(&fixture(), &db, &["--apply"])).unwrap();

    has_lines(&again, &["* لوحات جديدة: 2\n"]);
    let got = contents(&pool).await.unwrap();
    for line in [
        "Aside: Orders",
        "Marketing: Leads, New name",
        "Marketing / Weekly: Orders",
    ] {
        assert!(got.iter().any(|held| held == line), "{line}: {got:?}");
    }
}

#[tokio::test]
async fn the_report_counts_the_tree_and_what_was_left_out() {
    let (_dir, db, _pool) = setup().await.unwrap();
    let output = run(&fixture(), &db, &["--apply"]).unwrap();
    let log = String::from_utf8_lossy(&output.stderr).into_owned();
    let text = stdout(Ok(output)).unwrap();

    has_lines(
        &text,
        &[
            "* مشاريع جديدة: 3، وموجودة من قبل: 0\n",
            "* مجلدات جديدة: 2، وموجودة من قبل: 0\n",
            "* مجموعات شخصية وما تحتها (لم تُنقل): 2\n",
            "* مجموعات مؤرشفة وما تحتها (لم تُنقل): 2\n",
            "* «Scratch» (رقم 5): في مجموعة شخصية\n",
            "* «Draft» (رقم 6): في مجموعة شخصية\n",
            "* «Retired» (رقم 7): في مجموعة مؤرشفة\n",
            "* «Retired too» (رقم 8): في مجموعة مؤرشفة\n",
            "«Spend» (رقم 4) إلى «Marketing / Weekly / Campaigns». البطاقات: 2",
        ],
    );
    // The collections left out are counted, never named.
    assert!(!text.contains(PERSONAL_NAME), "{text}");
    assert!(!text.contains("Old things"), "{text}");
    assert!(!text.contains("أعد التصدير بالسكربت الحالي ليبقى التداخل"));
    for name in [PERSONAL_NAME, "Marketing", "Weekly", "Spend", "Scratch"] {
        assert!(!log.contains(name), "{name} is in the log:\n{log}");
    }
}

#[tokio::test]
async fn a_dry_run_shows_the_tree_to_be_created_and_writes_nothing() {
    let (_dir, db, pool) = setup().await.unwrap();
    let tree = "\
* «تحليلاتنا» (جديد): 1، أسئلة: 2
* «Empty» (جديد): 0
* «Marketing» (جديد): 1
  * «Weekly» (جديد): 1
    * «Campaigns» (جديد): 1
";
    for args in [&[][..], &["--dry-run"]] {
        let text = stdout(run(&fixture(), &db, args)).unwrap();
        has_lines(&text, &["تجربة بلا كتابة", tree]);
        assert!(folders::tree(&pool).await.unwrap().is_empty());
    }
    let both = run(&fixture(), &db, &["--dry-run", "--apply"]).unwrap();
    assert!(!both.status.success());
    assert!(folders::tree(&pool).await.unwrap().is_empty());
}

#[tokio::test]
async fn an_export_without_locations_reads_as_projects_only_and_asks_for_a_new_one() {
    let (dir, db, pool) = setup().await.unwrap();
    let old = json!([
        {"id": "root", "name": "Our analytics"},
        {"id": 4, "name": "Marketing"},
        {"id": 7, "name": "Weekly"},
        {"id": 9, "name": "Campaigns"},
        {"id": 11, "name": PERSONAL_NAME}
    ]);
    let export = export_with(dir.path(), Some(old)).unwrap();

    let text = stdout(run(&export, &db, &["--apply"])).unwrap();

    has_lines(&text, &["أعد التصدير بالسكربت الحالي ليبقى التداخل"]);
    let tree = folders::tree(&pool).await.unwrap();
    assert!(tree.roots().count() == tree.len(), "all are projects");
    let got = contents(&pool).await.unwrap();
    for line in ["تحليلاتنا: Overview", "Weekly: Orders", "Campaigns: Spend"] {
        assert!(got.iter().any(|held| held == line), "{line}: {got:?}");
    }
}

#[tokio::test]
async fn a_collection_under_one_the_account_cannot_see_goes_under_the_nearest_one() {
    let (dir, db, pool) = setup().await.unwrap();
    let listed = json!([
        {"id": 4, "name": "Marketing", "location": "/", "personal": false},
        {"id": 7, "name": "Weekly", "location": "/99/", "personal": false},
        {"id": 9, "name": "Campaigns", "location": "/4/99/", "personal": false}
    ]);
    let export = export_with(dir.path(), Some(listed)).unwrap();

    let text = stdout(run(&export, &db, &["--apply"])).unwrap();

    has_lines(&text, &["* مجموعات أبوها ليس في التصدير: 2"]);
    let got = contents(&pool).await.unwrap();
    for line in ["Weekly: Orders", "Marketing / Campaigns: Spend"] {
        assert!(got.iter().any(|held| held == line), "{line}: {got:?}");
    }
}

#[tokio::test]
async fn two_collections_with_one_name_under_one_parent_make_one_folder() {
    let (dir, db, pool) = setup().await.unwrap();
    let listed = json!([
        {"id": 4, "name": "Marketing", "location": "/", "personal": false},
        {"id": 7, "name": "Marketing", "location": "/", "personal": false}
    ]);
    let export = export_with(dir.path(), Some(listed)).unwrap();

    let text = stdout(run(&export, &db, &["--apply"])).unwrap();

    has_lines(
        &text,
        &["* مجموعات بالاسم نفسه تحت أب واحد صارت مجلداً واحداً: 1\n"],
    );
    let got = contents(&pool).await.unwrap();
    assert!(
        got.contains(&"Marketing: Leads, Orders".to_owned()),
        "{got:?}"
    );
}

/// Collection `i` in collection `i - 1`, `levels` of them.
fn chain(levels: i64) -> Value {
    let listed: Vec<Value> = (1..=levels)
        .map(|id| {
            let above: String = (1..id).map(|a| format!("{a}/")).collect();
            json!({"id": id, "name": format!("level {id}"),
                   "location": format!("/{above}"), "personal": false})
        })
        .collect();
    json!(listed)
}

#[tokio::test]
async fn a_tree_deeper_than_mijhar_takes_fails_before_anything_is_written() {
    let (dir, db, pool) = setup().await.unwrap();
    let export = export_with(dir.path(), Some(chain(21))).unwrap();
    for args in [&[][..], &["--apply"]] {
        let output = run(&export, &db, args).unwrap();
        assert!(!output.status.success());
        let log = String::from_utf8_lossy(&output.stderr);
        assert!(log.contains("collection 21") && log.contains("20"), "{log}");
        assert!(!log.contains("level "), "{log}");
        assert!(contents(&pool).await.unwrap().is_empty());
    }

    // Twenty levels fit.
    let export = export_with(dir.path(), Some(chain(20))).unwrap();
    stdout(run(&export, &db, &["--apply"])).unwrap();
    assert_eq!(folders::tree(&pool).await.unwrap().len(), 21);
}

#[tokio::test]
async fn more_folders_than_mijhar_takes_fails_before_anything_is_written() {
    let (dir, db, pool) = setup().await.unwrap();
    // 4,999 collections and the root one's project are exactly 5,000
    // folders, which the one mijhar already holds makes too many.
    let listed: Vec<Value> = (1..=4999)
        .map(|id| json!({"id": id, "name": format!("c{id}"), "location": "/", "personal": false}))
        .collect();
    let export = export_with(dir.path(), Some(json!(listed))).unwrap();
    make_folder(&pool, None, "Mine").await.unwrap();

    let output = run(&export, &db, &["--apply"]).unwrap();

    assert!(!output.status.success());
    let log = String::from_utf8_lossy(&output.stderr);
    assert!(log.contains("5000") && log.contains("5001"), "{log}");
    assert_eq!(contents(&pool).await.unwrap(), ["Mine:"]);
}
