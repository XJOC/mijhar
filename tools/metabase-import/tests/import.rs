//! Runs the built tool on a handmade export against a temporary database.

mod common;

use std::fs::File;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};

use bi_engine::guard;
use bi_engine::template::{self, VarKind, Variable};
use bi_store::json_fields::{DashboardFilter, FilterKind, VisualConfig};
use bi_store::models::{ChartType, Project, Widget};
use bi_store::repos::{dashboards, widgets};
use common::{TestResult, create_project, roots, stdout};
use sqlx::SqlitePool;
use tempfile::TempDir;

/// The fixture files, with the kind `scripts/metabase-export.sh` passes to
/// the filter for each.
const EXPORT_FILES: [(&str, &str); 6] = [
    ("cards.json", "cards"),
    ("dashboards.json", "dashboards"),
    ("dashboards/1.json", "dashboard"),
    ("dashboards/2.json", "dashboard"),
    ("dashboards/3.json", "dashboard"),
    ("fields.json", "fields"),
];

/// Fields the fixture export carries that the filter has to drop: data
/// statistics, hints at column values, user emails and a variable's default
/// value. A dashboard filter's default is kept, so it holds another value.
const SENSITIVE: [&str; 7] = [
    "\"result_metadata\"",
    "\"fingerprint\"",
    "\"has_field_values\"",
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

async fn setup() -> TestResult<(TempDir, PathBuf, SqlitePool, Project)> {
    let dir = tempfile::tempdir()?;
    let db = dir.path().join("mijhar.db");
    let pool = bi_store::db::open(&db).await?;
    let project = create_project(&pool, "shop").await?;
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
async fn written(pool: &SqlitePool) -> TestResult<Vec<String>> {
    let mut out = Vec::new();
    for folder in roots(pool).await? {
        for summary in dashboards::list(pool, folder.id).await? {
            let d = dashboards::get(pool, summary.id).await?;
            out.push(format!(
                "{} / {} {:?} {:?}",
                folder.name, d.title, d.description, d.filters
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

/// The id of the dashboard titled `title` in any project.
async fn dashboard_id(pool: &SqlitePool, title: &str) -> TestResult<i64> {
    for folder in roots(pool).await? {
        let summaries = dashboards::list(pool, folder.id).await?;
        if let Some(found) = summaries.iter().find(|d| d.title == title) {
            return Ok(found.id);
        }
    }
    Err(format!("no dashboard {title}").into())
}

/// The projects by name, in the order the sidebar shows them.
async fn root_names(pool: &SqlitePool) -> TestResult<Vec<String>> {
    Ok(roots(pool).await?.into_iter().map(|f| f.name).collect())
}

async fn dashboard_count(pool: &SqlitePool) -> TestResult<usize> {
    let mut count = 0;
    for folder in roots(pool).await? {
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
        default_values: Vec::new(),
        values_query: None,
        range_to: None,
        depends_on: None,
    }
}

#[tokio::test]
async fn a_dry_run_writes_nothing_and_reports_everything() {
    let (dir, db, pool, _) = setup().await.unwrap();
    let report_path = dir.path().join("report.md");
    let report_arg = report_path.to_str().unwrap();
    let text = stdout(import(&db, &["--report", report_arg])).unwrap();

    assert!(roots(&pool).await.unwrap().is_empty());
    assert_eq!(std::fs::read_to_string(&report_path).unwrap(), text);
    assert!(text.contains("تجربة بلا كتابة"));
    for line in [
        "* لوحات جديدة: 2",
        "* لوحات لم تُنقل: 1",
        "* بطاقات جديدة: 7",
        "* بطاقات صارت جدولاً لأن نوع رسمها غير مدعوم: 1\n  * sankey: 1\n",
        "* بطاقات لم تُنقل: 5",
        "* أسئلة محفوظة جديدة: 8",
        "* لا تعرضها أي لوحة: 1",
        "* فلاتر: 7",
        "* «Sales» (جديد): 2، أسئلة: 7",
        "* «تحليلاتنا» (جديد): 0، أسئلة: 1",
        "«Warehouse» (رقم 2): لا بطاقة فيها قابلة للنقل",
        "* بطاقة رقم 3 «Builder question» في لوحة «Sales»: سؤال مبني بالواجهة",
        "* بطاقة رقم 4 «Orders in range» في لوحة «Sales»: يستعمل Field Filter لا يُحوَّل: \
         تصدير قديم بلا widget-type. أعد التصدير بالسكربت الحالي",
        "* بطاقة رقم 13 «Orders by region» في لوحة «Orders»: يستعمل Field Filter لا يُحوَّل: \
         أداة الإدخال category",
        "* بطاقات جديدة حُوِّل فيها Field Filter: 3\n  * منها داخل [[ ]]: 1\n  \
         * منها باسم مستعار للجدول: 1",
        "* بطاقات لم تُنقل بسبب Field Filter: 2",
        "  * تصدير قديم بلا widget-type: 1",
        "  * أداة الإدخال category: 1",
        "* تنبيه: أعمدة TIMESTAMP في Field Filters المحوَّلة تُقارن بمنطقة خادم القاعدة الزمنية",
        "* تنبيه: نطاق التاريخ داخل [[ ]] يُطبَّق حين يُملأ طرفاه معاً",
        "«Orders» (رقم 3) إلى «Sales». البطاقات: 3، والفلاتر: 4",
        "«Cleanup» في لوحة «Sales»: رفضها فحص SQL برمز sql_not_select",
        "«Stock levels» في لوحة «Warehouse»: قاعدتها في Metabase رقم 9",
        "«Status funnel» صارت جدولاً، ونوعها في Metabase هو sankey",
        "* بطاقة بلا سؤال لم تُنقل: نوع غير معروف",
        "* الفلتر «Status» تُنقل قيمته الافتراضية للوحة الجديدة",
        "* الفلتر «Created» تُنقل قيمته الافتراضية للوحة الجديدة",
        "فلاتر Metabase غير مربوطة بمتغير SQL ولم تُنقل: Region",
        "لا يملؤها فلتر في Metabase: min",
    ] {
        assert!(text.contains(line), "missing {line:?} in:\n{text}");
    }
}

#[tokio::test]
async fn apply_writes_the_dashboard_and_a_second_run_adds_nothing() {
    let (dir, db, pool, _) = setup().await.unwrap();
    let first = stdout(import(&db, &["--apply"])).unwrap();
    assert!(first.contains("الوضع: كتابة"));
    assert!(first.contains("  * sankey: 1\n"));

    // Each collection is a project, whatever database its cards read. The
    // card of the root collection is on no dashboard.
    assert_eq!(root_names(&pool).await.unwrap(), ["تحليلاتنا", "Sales"]);
    let folder_list = roots(&pool).await.unwrap();
    let summaries = dashboards::list(&pool, folder_list[1].id).await.unwrap();
    assert_eq!(summaries.len(), 2);
    let sales = dashboard_id(&pool, "Sales").await.unwrap();
    let dashboard = dashboards::get(&pool, sales).await.unwrap();
    assert_eq!(dashboard.description, "Daily numbers");
    assert_eq!(
        dashboard.filters,
        [
            DashboardFilter {
                default_values: vec!["paid".into()],
                depends_on: None,
                ..filter("status", "Status", FilterKind::Text)
            },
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
            ..Default::default()
        }
    );
    assert!(
        widget_list[1]
            .sql_query
            .contains("[[AND created_at >= {{since}}]]")
    );

    let export = copy_export(dir.path()).unwrap();
    let orders_file = export.join("dashboards/3.json");
    let orders_source = std::fs::read_to_string(&orders_file).unwrap();
    let changed = orders_source.replace("past30days", "past7days");
    assert_ne!(orders_source, changed);
    std::fs::write(orders_file, changed).unwrap();
    let second = stdout(import_from(&export, &db, &["--apply"])).unwrap();
    let orders = dashboard_id(&pool, "Orders").await.unwrap();
    let filters = dashboards::get(&pool, orders).await.unwrap().filters;
    assert_eq!(filters[0].name, "created_from");
    assert_eq!(filters[0].default_values, ["@day:30"]);
    assert_eq!(filters[1].name, "created_to");
    assert_eq!(filters[1].default_values, ["@day:1"]);
    assert_eq!(dashboard_count(&pool).await.unwrap(), 2);
    assert_eq!(roots(&pool).await.unwrap().len(), 2);
    assert_eq!(widgets::list(&pool, dashboard.id).await.unwrap().len(), 4);
    assert!(second.contains("* لوحات جديدة: 0"));
    assert!(!second.contains("  * sankey:"));
    assert!(second.contains("* لوحات موجودة من قبل (تُخطّيت): 2"));
    assert!(second.contains("«Sales» (رقم 1): لوحة بالعنوان نفسه في «Sales»"));
}

#[tokio::test]
async fn apply_lays_the_cards_out_on_mijhar_grid() {
    let (_dir, db, pool, _) = setup().await.unwrap();
    stdout(import(&db, &["--apply"])).unwrap();
    let sales = dashboard_id(&pool, "Sales").await.unwrap();
    let widget_list = widgets::list(&pool, sales).await.unwrap();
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
            ("Order count", ChartType::Kpi, 0, 6, 1),
            ("Daily sales", ChartType::Line, 1, 18, 2),
            ("Status funnel", ChartType::Table, 2, 12, 2),
            ("Big orders by status", ChartType::Pie, 3, 12, 3),
        ]
    );
}

#[tokio::test]
async fn a_saved_collection_list_names_the_folder() {
    let (dir, db, pool, _) = setup().await.unwrap();
    let export = copy_export(dir.path()).unwrap();
    let collections =
        r#"[{"id": "root", "name": "Our analytics"}, {"id": 5, "name": "Sales team"}]"#;
    std::fs::write(export.join("collections.json"), collections).unwrap();

    let text = stdout(import_from(&export, &db, &["--apply"])).unwrap();
    assert!(
        text.contains("* «Sales team» (جديد): 2، أسئلة: 7"),
        "{text}"
    );
    assert_eq!(root_names(&pool).await.unwrap(), ["تحليلاتنا", "Sales team"]);
}

#[tokio::test]
async fn cards_without_a_question_are_left_out_and_counted() {
    let (dir, db, pool, _) = setup().await.unwrap();
    let export = copy_export(dir.path()).unwrap();
    // Text and heading cards hold `{}` once the export filter drops their
    // keys, or `null`. A question's embedded card may lack fields; its card
    // then comes from cards.json.
    let notes = r#"{"id": 4, "name": "Notes", "collection_id": 5, "dashcards": [
        {"card_id": null, "card": {}, "row": 0, "col": 0, "size_x": 24, "size_y": 1,
         "visualization_settings": {"virtual_card": {"display": "iframe"}}},
        {"card_id": 2, "card": {"name": "Order count"},
         "row": 1, "col": 6, "size_x": 6, "size_y": 4},
        {"card_id": null, "card": null, "row": 1, "col": 0, "size_x": 6, "size_y": 2,
         "visualization_settings": {"virtual_card": {"display": "link"}}}]}"#;
    std::fs::write(export.join("dashboards/4.json"), notes).unwrap();

    let text = stdout(import_from(&export, &db, &["--apply"])).unwrap();
    let line = "«Notes» (رقم 4) إلى «Sales». البطاقات: 1، والفلاتر: 1\n  \
                * بطاقة بلا سؤال لم تُنقل: iframe\n  \
                * بطاقة بلا سؤال لم تُنقل: رابط\n";
    assert!(text.contains(line), "{text}");
    let notes = dashboard_id(&pool, "Notes").await.unwrap();
    let widget_list = widgets::list(&pool, notes).await.unwrap();
    let grid: Vec<_> = widget_list
        .iter()
        .map(|w| (w.title.as_str(), w.position, w.width, w.height))
        .collect();
    assert_eq!(grid, [("Order count", 0, 6, 1)]);
}

#[tokio::test]
async fn the_filtered_export_drops_sensitive_fields_and_imports_the_same() {
    let (dir, raw_db, raw_pool, _) = setup().await.unwrap();
    let (_other, db, pool, _) = setup().await.unwrap();
    let filtered = dir.path().join("filtered");
    filter_export(&filtered).unwrap();

    // The fixture has every field, so an empty list below means the filter
    // dropped them rather than the fixture lacking them.
    assert_eq!(sensitive_fields(&export_dir()).unwrap(), SENSITIVE);
    assert!(sensitive_fields(&filtered).unwrap().is_empty());

    let before = stdout(import(&raw_db, &["--apply"])).unwrap();
    let after = stdout(import_from(&filtered, &db, &["--apply"])).unwrap();
    assert_eq!(after, before);
    let raw_written = written(&raw_pool).await.unwrap();
    // Two dashboards: Orders with 3 widgets and Sales with 4.
    assert_eq!(raw_written.len(), 9);
    assert_eq!(written(&pool).await.unwrap(), raw_written);
}

/// What a dashboard user might type into `filter`, or nothing.
fn sample(filter: &DashboardFilter, filled: bool) -> Vec<String> {
    let values: &[&str] = match (filled, filter.kind, filter.multiple) {
        (false, _, _) => &[],
        (true, FilterKind::Date, _) => &["2024-01-31"],
        (true, FilterKind::Text, true) => &["paid", "sent"],
        (true, FilterKind::Text, false) => &["paid"],
        (true, FilterKind::Number, _) => &["1"],
    };
    values.iter().map(|v| (*v).to_owned()).collect()
}

/// Renders each widget with every dashboard filter, filled or empty, the
/// way the server passes them by name, and runs the guard on the result.
/// Returns how many values each widget binds.
fn render_all(
    filters: &[DashboardFilter],
    widgets: &[Widget],
    filled: bool,
) -> TestResult<Vec<usize>> {
    let values: Vec<_> = filters.iter().map(|f| sample(f, filled)).collect();
    let vars: Vec<Variable<'_>> = filters
        .iter()
        .zip(&values)
        .map(|(f, values)| Variable {
            name: &f.name,
            kind: match f.kind {
                FilterKind::Text => VarKind::Text,
                FilterKind::Number => VarKind::Number,
                FilterKind::Date => VarKind::Date,
            },
            multiple: f.multiple,
            values,
        })
        .collect();
    let mut binds = Vec::new();
    for widget in widgets {
        let rendered = template::render(&widget.sql_query, &vars)?;
        guard::check(&rendered.sql, "shop")?;
        binds.push(rendered.binds.len());
    }
    Ok(binds)
}

#[tokio::test]
async fn apply_rewrites_field_filters_into_sql_the_engine_accepts() {
    let (_dir, db, pool, _) = setup().await.unwrap();
    stdout(import(&db, &["--apply"])).unwrap();
    let orders = dashboard_id(&pool, "Orders").await.unwrap();
    let dashboard = dashboards::get(&pool, orders).await.unwrap();
    let status = DashboardFilter {
        default_values: vec!["paid".into()],
        multiple: true,
        depends_on: None,
        ..filter("status", "Status", FilterKind::Text)
    };
    assert_eq!(
        dashboard.filters,
        [
            DashboardFilter {
                range_to: Some("created_to".to_owned()),
                default_values: vec!["@day:30".into()],
                depends_on: None,
                ..filter("created_from", "Created (من)", FilterKind::Date)
            },
            DashboardFilter {
                default_values: vec!["@day:1".into()],
                depends_on: None,
                ..filter("created_to", "Created (إلى)", FilterKind::Date)
            },
            status,
            filter("month", "Month", FilterKind::Date),
        ]
    );

    let widget_list = widgets::list(&pool, orders).await.unwrap();
    let titles: Vec<_> = widget_list.iter().map(|w| w.title.as_str()).collect();
    assert_eq!(
        titles,
        [
            "Orders by day",
            "Revenue in range",
            "Items shipped in a month"
        ]
    );
    assert_eq!(
        widget_list[0].sql_query,
        "SELECT DATE(created_at) AS day, COUNT(*) AS orders FROM orders WHERE \
         (1 = 1 [[AND `orders`.`created_at` >= {{created_from}}]] \
         [[AND `orders`.`created_at` < {{created_to}} + INTERVAL 1 DAY]]) \
         AND (1 = 1 [[AND `orders`.`status` IN ({{status}})]]) GROUP BY day"
    );
    assert!(
        widget_list[1]
            .sql_query
            .ends_with("]]) -- {{created}} comes from the dashboard")
    );
    // The question reads the table as `o`, so MySQL knows no `orders` there.
    let aliased = "FROM orders o WHERE (1 = 1 [[AND `o`.`created_at` >= {{created_from}}]]";
    assert!(widget_list[1].sql_query.contains(aliased));
    let month = "WHERE 1=1 [[AND (`order items`.`shipped_on` >= DATE_FORMAT({{month}}, '%Y-%m-01')";
    assert!(widget_list[2].sql_query.contains(month));
    assert!(widget_list[2].sql_query.ends_with("INTERVAL 1 MONTH)]]"));

    let filled = render_all(&dashboard.filters, &widget_list, true).unwrap();
    assert_eq!(filled, [4, 2, 2]);
    let empty = render_all(&dashboard.filters, &widget_list, false).unwrap();
    assert_eq!(empty, [0, 0, 0]);
}

#[tokio::test]
async fn an_unknown_project_slug_fails_without_writing() {
    let (_dir, db, pool, _) = setup().await.unwrap();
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
    assert_eq!(dashboard_count(&pool).await.unwrap(), 0);
}

#[test]
fn a_missing_database_file_is_not_created() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("absent.db");
    let output = import(&db, &[]).unwrap();
    assert!(!output.status.success());
    assert!(!db.exists());
}
