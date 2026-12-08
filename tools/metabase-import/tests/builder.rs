//! Questions built in the query builder, moved end to end: a dashboard that
//! mixes them with a SQL question, filters mapped to their columns directly
//! and through a foreign key, a filter type the rules do not know, and a
//! dashboard whose cards are all built in the builder.

mod common;

use std::path::Path;
use std::process::Command;

use bi_store::models::ChartType;
use bi_store::repos::{dashboards, folders, widgets};
use common::{TestResult, create_project, stdout};
use sqlx::SqlitePool;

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

const BUCKET: &str = "CAST(DATE_FORMAT(`orders`.`created_at`, '%Y-%m-01') AS DATE)";

#[tokio::test]
async fn builder_questions_move_with_their_filters_and_the_rest_are_reported() -> TestResult<()> {
    let dir = tempfile::tempdir()?;
    let db = dir.path().join("mijhar.db");
    let pool = bi_store::db::open(&db).await?;
    let project = create_project(&pool, "shop").await?;

    let trial = stdout(import(&db, &[]))?;
    assert!(
        folders::list(&pool, project.id).await?.is_empty(),
        "a dry run wrote"
    );

    let report = stdout(import(&db, &["--apply"]))?;
    let folder = folders::list(&pool, project.id).await?.remove(0);
    let boards = dashboards::list(&pool, folder.id).await?;
    let titles: Vec<_> = boards.iter().map(|d| d.title.as_str()).collect();
    assert_eq!(titles, ["Only builder", "Sales"]);

    sales_cards(&pool, boards[1].id).await?;
    sales_filters(&pool, boards[1].id).await?;
    let all_builder = widgets::list(&pool, boards[0].id).await?;
    assert_eq!(all_builder.len(), 2);
    assert!(all_builder[0].sql_query.starts_with("SELECT "));
    assert!(!all_builder[0].sql_query.contains("[["));

    for text in [&trial, &report] {
        reports_what_was_translated_and_what_was_not(text);
    }
    Ok(())
}

async fn sales_cards(pool: &SqlitePool, board: i64) -> TestResult<()> {
    let cards = widgets::list(pool, board).await?;
    let moved: Vec<_> = cards
        .iter()
        .map(|w| (w.title.as_str(), w.chart_type))
        .collect();
    let expected = [
        ("Orders count", ChartType::Kpi),
        ("Revenue by month", ChartType::Line),
        ("Orders by region", ChartType::Bar),
    ];
    assert_eq!(moved, expected);
    assert_eq!(cards[0].sql_query, "SELECT COUNT(*) AS n FROM orders");

    let revenue = &cards[1];
    let sql = format!(
        "SELECT {BUCKET} AS `created_at`, SUM(`orders`.`total`) AS `sum`\nFROM `orders`\n\
         WHERE 1 = 1 [[AND `orders`.`created_at` >= {{{{date_range_from}}}}]] \
         [[AND `orders`.`created_at` < {{{{date_range_to}}}} + INTERVAL 1 DAY]]\n\
         GROUP BY {BUCKET}\nORDER BY {BUCKET}"
    );
    assert_eq!(revenue.sql_query, sql);
    // The saved axes name columns of the result, so they stay.
    assert_eq!(revenue.visual_config.x.as_deref(), Some("created_at"));
    assert_eq!(revenue.visual_config.y, ["sum"]);

    let regions = &cards[2];
    let through_key = "[[AND `orders`.`customer_id` IN (SELECT `customers`.`id` FROM `customers` \
                       WHERE `customers`.`region` IN ({{region}}))]]";
    assert!(
        regions.sql_query.contains(through_key),
        "{}",
        regions.sql_query
    );
    assert!(
        regions
            .sql_query
            .contains("[[AND `orders`.`created_at` >= {{date_range_from}}]]")
    );
    // The saved axis `REGION` is not a column of the result, so the axes
    // become the grouping column and the summary.
    assert_eq!(regions.visual_config.x.as_deref(), Some("region"));
    assert_eq!(regions.visual_config.y, ["count"]);
    Ok(())
}

async fn sales_filters(pool: &SqlitePool, board: i64) -> TestResult<()> {
    let board = dashboards::get(pool, board).await?;
    let filters: Vec<_> = board
        .filters
        .iter()
        .map(|f| (f.name.as_str(), f.label.as_str(), f.multiple))
        .collect();
    let expected = [
        ("date_range_from", "Date (من)", false),
        ("date_range_to", "Date (إلى)", false),
        ("region", "Region", true),
    ];
    assert_eq!(filters, expected);
    Ok(())
}

fn reports_what_was_translated_and_what_was_not(report: &str) {
    assert!(report.contains("## الأسئلة المبنية بالواجهة"), "{report}");
    assert!(report.contains("* بطاقات تُرجمت إلى SQL: 4"), "{report}");
    assert!(report.contains("* بطاقات رُفضت: 3"), "{report}");
    let lines = [
        "* بطاقة رقم 4 «Uses a metric» في لوحة «Sales»: سؤال مبني بالواجهة لا يُترجم: \
         `metric` is not translated",
        "* بطاقة رقم 5 «All the rows» في لوحة «Sales»: سؤال مبني بالواجهة لا يُترجم: \
         not translated: rows without a fields list",
        "* بطاقة رقم 7 «Filtered by a number» في لوحة «Sales»: سؤال مبني بالواجهة لا يُترجم: \
         `dashboard filter type number/=` is not translated",
    ];
    for line in lines {
        assert!(report.contains(line), "{line}\n{report}");
    }
}
