//! A second import over the first (plan 2.33): the questions mijhar holds are
//! known and not written twice, and the limit on them stops a run before it
//! writes anything.

mod common;

use bi_store::repos::folders::{self, FolderInput};
use common::questions::{Mijhar, has_lines, run, shows};

#[tokio::test]
async fn a_second_run_writes_nothing() {
    let mijhar = Mijhar::new().await.unwrap();
    mijhar.import(&["--apply"]).unwrap();
    let counts = "SELECT (SELECT COUNT(*) FROM questions) * 1000000 \
                  + (SELECT COUNT(*) FROM widgets) * 1000 + (SELECT COUNT(*) FROM alerts)";
    let before: i64 = sqlx::query_scalar(counts)
        .fetch_one(&mijhar.pool)
        .await
        .unwrap();

    let report = mijhar.import(&["--apply"]).unwrap();

    let after: i64 = sqlx::query_scalar(counts)
        .fetch_one(&mijhar.pool)
        .await
        .unwrap();
    assert_eq!(after, before);
    has_lines(
        &report,
        &[
            "* أسئلة محفوظة جديدة: 0\n",
            "* أسئلة محفوظة موجودة من قبل: 9\n",
            "* لوحات جديدة: 0\n",
            "للمشاركة أعد النقل على مخزن جديد.",
        ],
    );
}

/// The admin edited a question and renamed its dashboards, so the next run
/// writes them again over the questions mijhar has.
#[tokio::test]
async fn a_dashboard_written_again_places_the_questions_mijhar_has() {
    let mijhar = Mijhar::new().await.unwrap();
    mijhar.import(&["--apply"]).unwrap();
    let first = mijhar.cards("Board one").await.unwrap();
    mijhar.rename("Board one", "Kept one").await.unwrap();
    mijhar.rename("Board two", "Kept two").await.unwrap();
    let edited = "SELECT COUNT(*) AS n FROM orders";
    mijhar.set_sql("Total orders", edited).await.unwrap();
    // Without the optional blocks, no dashboard filter narrows it.
    mijhar.set_sql("Orders by month", edited).await.unwrap();

    let report = mijhar.import(&["--apply"]).unwrap();

    has_lines(&report, &["* أسئلة محفوظة جديدة: 0\n"]);
    assert_eq!(mijhar.saved().await.unwrap().len(), 9);
    let again = mijhar.cards("Board one").await.unwrap();
    for title in ["Total orders", "Single board", "Status share"] {
        assert_eq!(shows(&again[title]), shows(&first[title]), "{title}");
    }
    assert_eq!(again["Total orders"].sql_query, edited);
    // The question mijhar holds would drop this card's date filter.
    assert_eq!(shows(&again["Orders by month"]), None);
    assert!(
        again["Orders by month"]
            .sql_query
            .contains("{{date_range_from}}")
    );
    has_lines(
        &report,
        &["  * «Orders by month» في لوحة «Board one»: السؤال الموجود في مِجهَر لا يأخذ ربط فلاترها"],
    );
}

/// 4,992 held and 9 new are one more than mijhar takes.
#[tokio::test]
async fn more_questions_than_mijhar_takes_fails_before_anything_is_written() {
    let mijhar = Mijhar::new().await.unwrap();
    let input = FolderInput {
        parent_id: None,
        name: "Mine".to_owned(),
        sort_order: 0,
    };
    let folder = folders::create(&mijhar.pool, &input).await.unwrap();
    sqlx::query(
        "INSERT INTO questions_all (folder_id, project_id, title, chart_type, sql_query, \
                                visual_config_json) \
         WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 4992) \
         SELECT ?, (SELECT id FROM projects), 'mine ' || i, 'table', 'SELECT 1', \
                '{\"x\":null,\"y\":[]}' FROM n",
    )
    .bind(folder.id)
    .execute(&mijhar.pool)
    .await
    .unwrap();

    let output = run(&mijhar.db, &["--apply"]).unwrap();

    assert!(!output.status.success());
    let log = String::from_utf8_lossy(&output.stderr);
    assert!(log.contains("5001 saved questions"), "{log}");
    assert_eq!(folders::tree(&mijhar.pool).await.unwrap().len(), 1);
}
