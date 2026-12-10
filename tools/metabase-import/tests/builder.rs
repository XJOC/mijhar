//! Questions built in the query builder, moved end to end: a dashboard that
//! mixes them with a SQL question, filters mapped to their columns directly
//! and through a foreign key, a filter type the rules do not know, and a
//! dashboard that places two of the same questions with no filter of its own.

mod common;

use std::path::Path;
use std::process::Command;

use bi_store::models::ChartType;
use bi_store::repos::{dashboards, widgets};
use common::{TestResult, create_project, roots, stdout};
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
    create_project(&pool, "shop").await?;

    let trial = stdout(import(&db, &[]))?;
    assert!(roots(&pool).await?.is_empty(), "a dry run wrote");

    let report = stdout(import(&db, &["--apply"]))?;
    let folder = roots(&pool).await?.remove(0);
    let boards = dashboards::list(&pool, folder.id).await?;
    let titles: Vec<_> = boards.iter().map(|d| d.title.as_str()).collect();
    assert_eq!(titles, ["Only builder", "Sales"]);

    sales_cards(&pool, boards[1].id).await?;
    sales_filters(&pool, boards[1].id).await?;
    shares_its_questions(&pool, &boards).await?;

    definitions(&pool, &boards).await?;

    for text in [&trial, &report] {
        reports_what_was_translated_and_what_was_not(text);
    }
    Ok(())
}

/// "Only builder" places the questions "Sales" does, so their SQL has the
/// optional blocks of the filters mapped there. This dashboard has no such
/// filter, so every block drops out and the numbers are the question's own.
async fn shares_its_questions(
    pool: &SqlitePool,
    boards: &[bi_store::models::DashboardSummary],
) -> TestResult<()> {
    let only = widgets::list(pool, boards[0].id).await?;
    let sales = widgets::list(pool, boards[1].id).await?;
    let question = |w: &bi_store::models::Widget| w.question.map(|q| q.id);
    assert_eq!(only.len(), 2);
    for (placed, original) in only.iter().zip(&sales[1..]) {
        assert!(question(placed).is_some());
        assert_eq!(question(placed), question(original));
        assert!(placed.sql_query.contains("[["), "{}", placed.sql_query);
    }
    assert!(
        dashboards::get(pool, boards[0].id)
            .await?
            .filters
            .is_empty()
    );
    Ok(())
}

/// The cards a builder can open carry their definition; the one whose
/// dashboard filter goes through a foreign key carries SQL alone.
async fn definitions(
    pool: &SqlitePool,
    boards: &[bi_store::models::DashboardSummary],
) -> TestResult<()> {
    let sales = widgets::list_with_builder(pool, boards[1].id).await?;
    let held: Vec<_> = sales
        .iter()
        .map(|w| (w.title.as_str(), w.builder.is_some()))
        .collect();
    assert_eq!(
        held,
        [
            ("Orders count", false),
            ("Revenue by month", true),
            ("Orders by region", false)
        ]
    );
    let revenue = serde_json::to_value(&sales[1].builder)?;
    assert_eq!(revenue["table"], "orders");
    assert_eq!(revenue["measures"][0]["fn"], "sum");
    assert_eq!(revenue["breakdowns"][0]["bucket"], "month");
    assert_eq!(revenue["conditions"][0]["op"], "filter_range");
    assert_eq!(revenue["conditions"][0]["from"], "date_range_from");
    // "Only builder" shows the same two questions, definitions or not.
    let only = widgets::list_with_builder(pool, boards[0].id).await?;
    let held: Vec<_> = only.iter().map(|w| w.builder.is_some()).collect();
    assert_eq!(held, [true, false]);
    // What a viewer reads never carries it.
    assert!(
        widgets::list(pool, boards[0].id)
            .await?
            .iter()
            .all(|w| w.builder.is_none())
    );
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
    // The shared question on a foreign-key filter has no definition on
    // either of its dashboards.
    assert!(report.contains("* بطاقات بتعريف للمنشئ: 2\n"), "{report}");
    assert!(
        report.contains("* بطاقات بلا تعريف، SQL وحده: 2\n"),
        "{report}"
    );
    let why = "  * 2 بسبب: a dashboard filter on a column through a foreign key";
    assert!(report.contains(why), "{report}");
    let lines = [
        "* بطاقة رقم 4 «Uses a metric» في لوحة «Sales»: سؤال مبني بالواجهة لا يُترجم: \
         `metric` is not translated",
        "* بطاقة رقم 5 «All the rows» في لوحة «Sales»: سؤال مبني بالواجهة لا يُترجم: \
         not translated: rows without a fields list",
        "* بطاقة رقم 7 «Filtered by a number» في لوحة «Sales»: سؤال مبني بالواجهة لا يُترجم: \
         `dashboard filter type number/=` is not translated. السؤال نفسه محفوظ في مجلده",
    ];
    for line in lines {
        assert!(report.contains(line), "{line}\n{report}");
    }
}
