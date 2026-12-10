//! The import finds or creates a project for each Metabase database from
//! `databases.json`, so `--map` is optional.

mod common;

use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use bi_store::models::Project;
use bi_store::repos::projects::{self, ConnectionInput, ProjectInput};
use bi_store::repos::{dashboards, widgets};
use common::{TestResult, contents, create_project, roots, stdout};
use sqlx::SqlitePool;
use tempfile::TempDir;

/// Databases 2 (Shop) and 3 (CRM, through a tunnel) become projects.
/// 4 is PostgreSQL and 7 has no host, so they get none. 5 (Warehouse) is
/// mapped by hand, and 6 (Idle) has no question.
fn export_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/databases")
}

fn import(export: &Path, db: &Path, extra: &[&str]) -> io::Result<Output> {
    Command::new(env!("CARGO_BIN_EXE_metabase-import"))
        .arg("--export")
        .arg(export)
        .arg("--db")
        .arg(db)
        .args(extra)
        .output()
}

/// A mijhar database holding the `warehouse` project the map names.
async fn setup() -> TestResult<(TempDir, PathBuf, SqlitePool, Project)> {
    let dir = tempfile::tempdir()?;
    let db = dir.path().join("mijhar.db");
    let pool = bi_store::db::open(&db).await?;
    let warehouse = create_project(&pool, "warehouse").await?;
    Ok((dir, db, pool, warehouse))
}

fn by_hand(slug: &str, host: &str, port: i64, db_name: &str) -> ProjectInput {
    ProjectInput {
        name: slug.to_owned(),
        slug: slug.to_owned(),
        kind: "mysql".to_owned(),
        connection: ConnectionInput::Fields {
            host: host.to_owned(),
            port,
            user: "admin-chose-this".to_owned(),
            password: None,
        },
        db_name: db_name.to_owned(),
        max_connections: 3,
        max_rows: 5000,
        max_bytes: 8_388_608,
        query_timeout_ms: 10_000,
        is_active: true,
    }
}

/// The columns a project made from `databases.json` fills, with whether the
/// password is still empty.
type Stored = (
    String,
    String,
    Option<String>,
    Option<String>,
    Option<i64>,
    Option<String>,
    String,
    bool,
    bool,
);

fn stored(p: &Project) -> Stored {
    (
        p.name.clone(),
        p.kind.clone(),
        p.env_url_key.clone(),
        p.db_host.clone(),
        p.db_port,
        p.db_user.clone(),
        p.db_name.clone(),
        p.is_active,
        p.db_password_enc.is_none(),
    )
}

fn expected(name: &str, host: &str, port: i64, user: &str, db_name: &str) -> Stored {
    (
        name.to_owned(),
        "mysql".to_owned(),
        None,
        Some(host.to_owned()),
        Some(port),
        Some(user.to_owned()),
        db_name.to_owned(),
        true,
        true,
    )
}

/// The dashboards whose cards read one database, as `folder / title`.
async fn titles(pool: &SqlitePool, database: i64) -> TestResult<Vec<String>> {
    let mut out = Vec::new();
    for folder in roots(pool).await? {
        for summary in dashboards::list(pool, folder.id).await? {
            let cards = widgets::list(pool, summary.id).await?;
            if cards.iter().any(|card| card.project_id == Some(database)) {
                out.push(format!("{} / {}", folder.name, summary.title));
            }
        }
    }
    Ok(out)
}

async fn slugs(pool: &SqlitePool) -> TestResult<Vec<String>> {
    let mut slugs: Vec<_> = projects::list(pool)
        .await?
        .into_iter()
        .map(|p| p.slug)
        .collect();
    slugs.sort();
    Ok(slugs)
}

#[tokio::test]
async fn a_dry_run_reports_the_projects_and_writes_nothing() {
    let (_dir, db, pool, _) = setup().await.unwrap();
    let text = stdout(import(&export_dir(), &db, &["--map", "5=warehouse"])).unwrap();

    assert_eq!(slugs(&pool).await.unwrap(), ["warehouse"]);
    for line in [
        "## القواعد\n",
        "### قواعد جديدة (ستُنشأ عند --apply)\n",
        "* «Shop» (قاعدة Metabase رقم 2): slug shop، العنوان db.example.com:3306، \
         db_name shop، المستخدم reader\n",
        "* «CRM» (قاعدة Metabase رقم 3): slug crm، العنوان crm.example.com:3307، \
         db_name crm، المستخدم analyst\n  * تنبيه: قاعدتها في Metabase تتصل عبر نفق SSH",
        "* قاعدة Metabase رقم 4 «Reports»: محرك postgres: الاتصال من الشاشة غير متاح له",
        "* قاعدة Metabase رقم 7 «Broken»: الحقل host غائب أو خارج حدود الشاشة",
        "اكتب كلمة مرور كل قاعدة جديدة من شاشة الإدارة، ثم اختبر الاتصال.\n",
        "* لوحات جديدة: 3\n",
    ] {
        assert!(text.contains(line), "missing {line:?} in:\n{text}");
    }
    // Idle has no question, and Warehouse is mapped: neither is a project
    // the import makes or reports.
    assert!(
        !text.contains("Idle") && !text.contains("رقم 5 «Warehouse»"),
        "{text}"
    );
    // The questions of a database without a project stay out, as they do
    // when `--map` is missing.
    assert!(
        text.contains("بطاقة رقم 4 «Report runs» في لوحة «CRM»"),
        "{text}"
    );
}

#[tokio::test]
async fn apply_creates_the_projects_without_a_password_and_fills_them() {
    let (_dir, db, pool, warehouse) = setup().await.unwrap();
    let text = stdout(import(
        &export_dir(),
        &db,
        &["--map", "5=warehouse", "--apply"],
    ))
    .unwrap();
    assert!(text.contains("### قواعد جديدة (أُنشئت)\n"), "{text}");

    assert_eq!(slugs(&pool).await.unwrap(), ["crm", "shop", "warehouse"]);
    let shop = projects::get_by_slug(&pool, "shop").await.unwrap();
    let crm = projects::get_by_slug(&pool, "crm").await.unwrap();
    assert_eq!(
        stored(&shop),
        expected("Shop", "db.example.com", 3306, "reader", "shop")
    );
    assert_eq!(
        stored(&crm),
        expected("CRM", "crm.example.com", 3307, "analyst", "crm")
    );
    // The limits are the table's defaults.
    let limits = (
        shop.max_connections,
        shop.max_rows,
        shop.max_bytes,
        shop.query_timeout_ms,
    );
    assert_eq!(limits, (3, 5000, 8_388_608, 10_000));

    // The dashboards are in the new projects, not under a placeholder id.
    assert_eq!(
        titles(&pool, shop.id).await.unwrap(),
        ["Sales / Shop overview"]
    );
    assert_eq!(titles(&pool, crm.id).await.unwrap(), ["Sales / CRM"]);
    assert_eq!(
        titles(&pool, warehouse.id).await.unwrap(),
        ["Sales / Warehouse"]
    );
    // Three databases, one project.
    assert_eq!(
        contents(&pool).await.unwrap(),
        ["Sales: CRM, Shop overview, Warehouse"]
    );
}

#[tokio::test]
async fn running_it_again_creates_no_second_project_and_no_second_dashboard() {
    let (_dir, db, pool, _) = setup().await.unwrap();
    let args = ["--map", "5=warehouse", "--apply"];
    stdout(import(&export_dir(), &db, &args)).unwrap();
    let first = slugs(&pool).await.unwrap();

    let again = stdout(import(&export_dir(), &db, &args)).unwrap();
    assert_eq!(slugs(&pool).await.unwrap(), first);
    for slug in ["shop", "crm"] {
        let project = projects::get_by_slug(&pool, slug).await.unwrap();
        assert_eq!(titles(&pool, project.id).await.unwrap().len(), 1);
    }
    for line in [
        "### قواعد جديدة (أُنشئت)\n\nلا شيء.\n",
        "* لوحات جديدة: 0\n",
        "* لوحات موجودة من قبل (تُخطّيت): 3\n",
    ] {
        assert!(again.contains(line), "missing {line:?} in:\n{again}");
    }
    // The projects the first run made are now the ones it uses.
    assert!(
        again.contains("* قاعدة Metabase رقم 2 «Shop» إلى القاعدة shop\n"),
        "{again}"
    );
    assert!(
        again.contains("* قاعدة Metabase رقم 3 «CRM» إلى القاعدة crm\n"),
        "{again}"
    );
}

#[tokio::test]
async fn a_project_the_admin_made_with_the_same_connection_is_used() {
    let (_dir, db, pool, _) = setup().await.unwrap();
    // The address differs in case, and the user and name are the admin's.
    let mine = projects::create(&pool, &by_hand("my-shop", "DB.Example.COM", 3306, "shop"))
        .await
        .unwrap();
    stdout(import(
        &export_dir(),
        &db,
        &["--map", "5=warehouse", "--apply"],
    ))
    .unwrap();

    assert_eq!(slugs(&pool).await.unwrap(), ["crm", "my-shop", "warehouse"]);
    assert_eq!(
        titles(&pool, mine.id).await.unwrap(),
        ["Sales / Shop overview"]
    );
}

#[tokio::test]
async fn a_map_wins_over_the_database_list() {
    let (_dir, db, pool, warehouse) = setup().await.unwrap();
    stdout(import(
        &export_dir(),
        &db,
        &["--map", "5=warehouse", "--map", "2=warehouse", "--apply"],
    ))
    .unwrap();

    assert_eq!(slugs(&pool).await.unwrap(), ["crm", "warehouse"]);
    let expected = ["Sales / Shop overview", "Sales / Warehouse"];
    let mut got = titles(&pool, warehouse.id).await.unwrap();
    got.sort();
    assert_eq!(got, expected);
}

#[tokio::test]
async fn an_export_without_a_database_list_works_with_map_alone() {
    let (dir, db, pool, warehouse) = setup().await.unwrap();
    let old = dir.path().join("old-export");
    copy_dir(&export_dir(), &old).unwrap();
    std::fs::remove_file(old.join("databases.json")).unwrap();

    let text = stdout(import(&old, &db, &["--map", "5=warehouse", "--apply"])).unwrap();
    assert!(
        text.contains("إعادة التصدير") || text.contains("أعد التصدير"),
        "{text}"
    );
    assert!(text.contains("databases.json"), "{text}");
    assert_eq!(slugs(&pool).await.unwrap(), ["warehouse"]);
    assert_eq!(
        titles(&pool, warehouse.id).await.unwrap(),
        ["Sales / Warehouse"]
    );
}

fn copy_dir(from: &Path, to: &Path) -> io::Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir(&entry.path(), &target)?;
        } else {
            std::fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}
