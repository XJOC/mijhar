//! A dashboard with tabs, text cards, the new chart types and filter value
//! sources, moved end to end.

mod common;

use std::path::Path;
use std::process::Command;

use bi_store::json_fields::{Better, KpiMode};
use bi_store::models::{ChartType, Dashboard};
use bi_store::repos::{dashboards, tabs, widgets};
use common::{create_project, roots, stdout};

fn import(db: &Path, extra: &[&str]) -> std::io::Result<std::process::Output> {
    Command::new(env!("CARGO_BIN_EXE_metabase-import"))
        .arg("--export")
        .arg(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/tabs"))
        .arg("--db")
        .arg(db)
        .args(["--map", "2=shop"])
        .args(extra)
        .output()
}

#[tokio::test]
async fn the_dashboard_moves_with_tabs_text_charts_and_filter_values() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("mijhar.db");
    let pool = bi_store::db::open(&db).await.unwrap();
    let project = create_project(&pool, "shop").await.unwrap();

    let report = stdout(import(&db, &["--apply"])).unwrap();

    let folder = roots(&pool).await.unwrap().remove(0);
    let board = dashboards::list(&pool, folder.id).await.unwrap().remove(0);
    let saved = tabs::list(&pool, board.id).await.unwrap();
    let names: Vec<_> = saved.iter().map(|t| t.name.as_str()).collect();
    assert_eq!(names, ["Sales", "Costs"]);
    let cards = widgets::list(&pool, board.id).await.unwrap();
    let placed: Vec<_> = cards
        .iter()
        .map(|w| (w.chart_type, w.tab_id == Some(saved[0].id)))
        .collect();
    assert_eq!(
        placed,
        [
            (ChartType::Heading, true),
            (ChartType::Hbar, true),
            (ChartType::Gauge, true),
            (ChartType::Table, false),
            (ChartType::Combo, false),
            (ChartType::Kpi, false),
            (ChartType::Kpi, false),
            (ChartType::Table, false),
            (ChartType::Text, false),
        ]
    );
    let combo = &cards[4].visual_config;
    assert_eq!(combo.y, ["total", "rate"]);
    assert_eq!(combo.lines, Some(vec!["rate".to_owned()]));
    assert_eq!(combo.second_axis, Some(false));
    let progress = &cards[5];
    assert_eq!(progress.title, "card 3");
    assert_eq!(progress.visual_config.goal, None);
    let smart = &cards[6];
    assert_eq!(smart.visual_config.kpi_mode, Some(KpiMode::Series));
    assert_eq!(smart.visual_config.better, Some(Better::Down));
    assert_eq!(cards[8].body.as_deref(), Some("Notes here"));

    let dashboard = dashboards::get(&pool, board.id).await.unwrap();
    filters_hold_their_values(&dashboard, project.id);
    reports_what_moved_and_what_did_not(&report);
}

fn filters_hold_their_values(dashboard: &Dashboard, project_id: i64) {
    let status = &dashboard.filters[0];
    assert_eq!(status.name, "status");
    let sql = status
        .values_query
        .as_ref()
        .map(|q| (q.project_id, q.sql.as_str()));
    let expected = "SELECT DISTINCT `status` FROM `orders` WHERE `status` IS NOT NULL \
                    ORDER BY `status`";
    assert_eq!(sql, Some((project_id, expected)));
    let tier = &dashboard.filters[1];
    assert_eq!(tier.allowed_values, ["gold", "silver", "bronze"]);
    assert!(!tier.multiple);
    assert_eq!(tier.default_values, ["gold"]);
}

fn reports_what_moved_and_what_did_not(report: &str) {
    for line in [
        "* تبويبات جديدة: 2\n",
        "* بطاقات عنوان: 1\n",
        "* بطاقات نص: 1\n",
        "* بطاقات صارت kpi لأن إعدادها لا يمر بالفحص: 1\n",
        "* فلاتر بقائمة قيم ثابتة: 1\n",
        "* فلاتر بقائمة قيم من استعلام: 1\n",
        "تبويب «Empty» لم يُنشأ",
        "«card 3» صارت kpi",
        "«card 1»: التكديس لا يُنقل",
        "الفلتر «Tier» تُنقل قيمته الافتراضية",
    ] {
        assert!(report.contains(line), "missing {line:?} in:\n{report}");
    }
}
