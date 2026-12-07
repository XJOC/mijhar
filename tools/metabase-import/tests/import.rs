//! Runs the built tool on a handmade export against a temporary database.

use std::error::Error;
use std::fs::File;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};

use bi_store::json_fields::{DashboardFilter, FilterKind, VisualConfig};
use bi_store::models::{ChartType, Layout, Project};
use bi_store::repos::projects::ProjectInput;
use bi_store::repos::{dashboards, folders, projects, widgets};
use sqlx::SqlitePool;
use tempfile::TempDir;

// Helpers return `Result` because clippy allows `unwrap` only inside the
// test functions themselves.
type TestResult<T> = Result<T, Box<dyn Error>>;

/// The fixture files, with the kind `scripts/metabase-export.sh` passes to
/// the filter for each.
const EXPORT_FILES: [(&str, &str); 4] = [
    ("cards.json", "cards"),
    ("dashboards.json", "dashboards"),
    ("dashboards/1.json", "dashboard"),
    ("dashboards/2.json", "dashboard"),
];

/// Fields the fixture export carries that the filter has to drop: data
/// statistics, user emails and default values.
const SENSITIVE: [&str; 6] = [
    "\"result_metadata\"",
    "\"fingerprint\"",
    "\"creator\"",
    "\"last-edit-info\"",
    "@example.com",
    "vip-customer-9431",
];

fn export_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/export")
}

fn import(db: &Path, extra: &[&str]) -> io::Result<Output> {
    import_from(&export_dir(), db, extra)
}

fn import_from(export: &Path, db: &Path, extra: &[&str]) -> io::Result<Output> {
    Command::new(env!("CARGO_BIN_EXE_metabase-import"))
        .arg("--export")
        .arg(export)
        .arg("--db")
        .arg(db)
        .args(["--map", "2=shop"])
        .args(extra)
        .output()
}

/// The report of a successful run; a failed run's log is the error.
fn stdout(output: io::Result<Output>) -> TestResult<String> {
    let output = output?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).into());
    }
    Ok(String::from_utf8(output.stdout)?)
}

async fn setup() -> TestResult<(TempDir, PathBuf, SqlitePool, Project)> {
    let dir = tempfile::tempdir()?;
    let db = dir.path().join("mijhar.db");
    let pool = bi_store::db::open(&db).await?;
    let input = ProjectInput {
        name: "Shop".to_owned(),
        slug: "shop".to_owned(),
        kind: "mysql".to_owned(),
        env_url_key: "SHOP_DB_URL".to_owned(),
        db_name: "shop".to_owned(),
        max_connections: 3,
        max_rows: 5000,
        max_bytes: 8_388_608,
        query_timeout_ms: 10_000,
        is_active: true,
    };
    let project = projects::create(&pool, &input).await?;
    Ok((dir, db, pool, project))
}

/// The fixture export copied into `dir`, which a test can then add to.
fn copy_export(dir: &Path) -> io::Result<PathBuf> {
    let to = dir.join("export");
    std::fs::create_dir_all(to.join("dashboards"))?;
    for (name, _) in EXPORT_FILES {
        std::fs::copy(export_dir().join(name), to.join(name))?;
    }
    Ok(to)
}

/// The fixture export written into `to` through the export script's filter.
fn filter_export(to: &Path) -> TestResult<()> {
    let filter = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../scripts/metabase-export.jq");
    std::fs::create_dir_all(to.join("dashboards"))?;
    for (name, kind) in EXPORT_FILES {
        let output = Command::new("jq")
            .args(["--arg", "kind", kind, "--from-file"])
            .arg(&filter)
            .stdin(File::open(export_dir().join(name))?)
            .stdout(File::create(to.join(name))?)
            .stderr(Stdio::piped())
            .output()?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("jq failed on {name}: {stderr}").into());
        }
    }
    Ok(())
}

/// The sensitive fields found in any file of an export folder.
fn sensitive_fields(dir: &Path) -> TestResult<Vec<&'static str>> {
    let mut text = String::new();
    for (name, _) in EXPORT_FILES {
        text.push_str(&std::fs::read_to_string(dir.join(name))?);
    }
    Ok(SENSITIVE
        .into_iter()
        .filter(|field| text.contains(field))
        .collect())
}

/// What `--apply` wrote, without ids and times, so two runs compare.
async fn written(pool: &SqlitePool, project_id: i64) -> TestResult<Vec<String>> {
    let mut out = Vec::new();
    for folder in folders::list(pool, project_id).await? {
        for summary in dashboards::list(pool, folder.id).await? {
            let d = dashboards::get(pool, summary.id).await?;
            out.push(format!(
                "{} / {} {:?} {:?} {:?}",
                folder.name, d.title, d.description, d.layout, d.filters
            ));
            for w in widgets::list(pool, d.id).await? {
                out.push(format!(
                    "{} {:?} {} {}x{} {:?} {}",
                    w.title,
                    w.chart_type,
                    w.position,
                    w.width,
                    w.height,
                    w.visual_config,
                    w.sql_query
                ));
            }
        }
    }
    Ok(out)
}

async fn dashboard_count(pool: &SqlitePool, project_id: i64) -> TestResult<usize> {
    let mut count = 0;
    for folder in folders::list(pool, project_id).await? {
        count += dashboards::list(pool, folder.id).await?.len();
    }
    Ok(count)
}

fn filter(name: &str, label: &str, kind: FilterKind) -> DashboardFilter {
    DashboardFilter {
        name: name.to_owned(),
        label: label.to_owned(),
        kind,
        multiple: false,
        allowed_values: vec![],
    }
}

#[tokio::test]
async fn a_dry_run_writes_nothing_and_reports_everything() {
    let (dir, db, pool, project) = setup().await.unwrap();
    let report_path = dir.path().join("report.md");
    let report_arg = report_path.to_str().unwrap();
    let text = stdout(import(&db, &["--report", report_arg])).unwrap();

    assert!(folders::list(&pool, project.id).await.unwrap().is_empty());
    assert_eq!(std::fs::read_to_string(&report_path).unwrap(), text);
    assert!(text.contains("تجربة بلا كتابة"));
    for line in [
        "* لوحات جديدة: 1",
        "* لوحات لم تُنقل: 1",
        "* بطاقات جديدة: 4",
        "* بطاقات لم تُنقل: 5",
        "* فلاتر: 3",
        "  * «Sales» في المشروع shop",
        "«Warehouse» (رقم 2): لا بطاقة فيها قابلة للنقل",
        "* بطاقة رقم 3 «Builder question» في لوحة «Sales»: سؤال مبني بالواجهة",
        "* بطاقة رقم 4 «Orders in range» في لوحة «Sales»: يستعمل Field Filter",
        "«Cleanup» في لوحة «Sales»: رفضها فحص SQL برمز sql_not_select",
        "«Stock levels» في لوحة «Warehouse»: قاعدتها في Metabase رقم 9",
        "* بطاقة رقم 6 «Scratch query»: ليست في أي لوحة",
        "«Status funnel» صارت جدولاً، ونوعها في Metabase هو funnel",
        "فلاتر Metabase غير مربوطة بمتغير SQL ولم تُنقل: Region",
        "لا يملؤها فلتر في Metabase: min",
    ] {
        assert!(text.contains(line), "missing {line:?} in:\n{text}");
    }
}

#[tokio::test]
async fn apply_writes_the_dashboard_and_a_second_run_adds_nothing() {
    let (_dir, db, pool, project) = setup().await.unwrap();
    let first = stdout(import(&db, &["--apply"])).unwrap();
    assert!(first.contains("الوضع: كتابة"));

    let folder_list = folders::list(&pool, project.id).await.unwrap();
    assert_eq!(folder_list.len(), 1);
    assert_eq!(folder_list[0].name, "Sales");
    let summaries = dashboards::list(&pool, folder_list[0].id).await.unwrap();
    assert_eq!(summaries.len(), 1);
    let dashboard = dashboards::get(&pool, summaries[0].id).await.unwrap();
    assert_eq!(dashboard.title, "Sales");
    assert_eq!(dashboard.description, "Daily numbers");
    assert_eq!(
        dashboard.filters,
        [
            filter("status", "Status", FilterKind::Text),
            filter("since", "Since", FilterKind::Date),
            filter("min", "Minimum", FilterKind::Number),
        ]
    );

    let widget_list = widgets::list(&pool, dashboard.id).await.unwrap();
    assert_eq!(widget_list[1].title, "Daily sales");
    assert_eq!(
        widget_list[1].visual_config,
        VisualConfig {
            x: Some("day".to_owned()),
            y: vec!["total".to_owned()],
            money: vec![],
        }
    );
    assert!(
        widget_list[1]
            .sql_query
            .contains("[[AND created_at >= {{since}}]]")
    );

    let second = stdout(import(&db, &["--apply"])).unwrap();
    assert_eq!(dashboard_count(&pool, project.id).await.unwrap(), 1);
    assert_eq!(folders::list(&pool, project.id).await.unwrap().len(), 1);
    assert_eq!(widgets::list(&pool, dashboard.id).await.unwrap().len(), 4);
    assert!(second.contains("* لوحات جديدة: 0"));
    assert!(second.contains("* لوحات موجودة من قبل (تُخطّيت): 1"));
    assert!(second.contains("«Sales» (رقم 1): لوحة بالعنوان نفسه في المشروع shop، المجلد «Sales»"));
}

#[tokio::test]
async fn apply_lays_the_cards_out_on_mijhar_grid() {
    let (_dir, db, pool, project) = setup().await.unwrap();
    stdout(import(&db, &["--apply"])).unwrap();
    let folder_id = folders::list(&pool, project.id).await.unwrap()[0].id;
    let dashboard_id = dashboards::list(&pool, folder_id).await.unwrap()[0].id;
    let dashboard = dashboards::get(&pool, dashboard_id).await.unwrap();
    assert_eq!(dashboard.layout, Layout::Seamed);

    let widget_list = widgets::list(&pool, dashboard_id).await.unwrap();
    let grid: Vec<_> = widget_list
        .iter()
        .map(|w| {
            (
                w.title.as_str(),
                w.chart_type,
                w.position,
                w.width,
                w.height,
            )
        })
        .collect();
    // Metabase sizes in the export, columns by rows: 6 by 4, 18 by 6,
    // 12 by 8 and 12 by 9.
    assert_eq!(
        grid,
        [
            ("Order count", ChartType::Kpi, 0, 1, 1),
            ("Daily sales", ChartType::Line, 1, 3, 2),
            ("Status funnel", ChartType::Table, 2, 2, 2),
            ("Big orders by status", ChartType::Pie, 3, 2, 3),
        ]
    );
}

#[tokio::test]
async fn a_saved_collection_list_names_the_folder() {
    let (dir, db, pool, project) = setup().await.unwrap();
    let export = copy_export(dir.path()).unwrap();
    let collections =
        r#"[{"id": "root", "name": "Our analytics"}, {"id": 5, "name": "Sales team"}]"#;
    std::fs::write(export.join("collections.json"), collections).unwrap();

    let text = stdout(import_from(&export, &db, &["--apply"])).unwrap();
    assert!(text.contains("  * «Sales team» في المشروع shop"), "{text}");
    let folder_list = folders::list(&pool, project.id).await.unwrap();
    assert_eq!(folder_list.len(), 1);
    assert_eq!(folder_list[0].name, "Sales team");
}

#[tokio::test]
async fn the_filtered_export_drops_sensitive_fields_and_imports_the_same() {
    let (dir, raw_db, raw_pool, raw_project) = setup().await.unwrap();
    let (_other, db, pool, project) = setup().await.unwrap();
    let filtered = dir.path().join("filtered");
    filter_export(&filtered).unwrap();

    // The fixture has every field, so an empty list below means the filter
    // dropped them rather than the fixture lacking them.
    assert_eq!(sensitive_fields(&export_dir()).unwrap(), SENSITIVE);
    assert!(sensitive_fields(&filtered).unwrap().is_empty());

    let before = stdout(import(&raw_db, &["--apply"])).unwrap();
    let after = stdout(import_from(&filtered, &db, &["--apply"])).unwrap();
    assert_eq!(after, before);
    let raw_written = written(&raw_pool, raw_project.id).await.unwrap();
    assert_eq!(raw_written.len(), 5);
    assert_eq!(written(&pool, project.id).await.unwrap(), raw_written);
}

#[tokio::test]
async fn an_unknown_project_slug_fails_without_writing() {
    let (_dir, db, pool, project) = setup().await.unwrap();
    let output = Command::new(env!("CARGO_BIN_EXE_metabase-import"))
        .arg("--export")
        .arg(export_dir())
        .arg("--db")
        .arg(&db)
        .args(["--map", "2=nope", "--apply"])
        .output()
        .unwrap();
    assert!(!output.status.success());
    assert!(String::from_utf8_lossy(&output.stderr).contains("nope"));
    assert_eq!(dashboard_count(&pool, project.id).await.unwrap(), 0);
}

#[test]
fn a_missing_database_file_is_not_created() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("absent.db");
    let output = import(&db, &[]).unwrap();
    assert!(!output.status.success());
    assert!(!db.exists());
}
