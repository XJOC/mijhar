//! A second import over a mijhar with things in its trash (plan 2.37): they
//! count as there, so nothing is written again or brought back, until they are
//! deleted for good. `fixtures/questions`, as in `questions.rs`.

mod common;

use bi_store::repos::trash::{self, Kind};
use bi_store::repos::{alerts, folders, widgets};
use common::TestResult;
use common::questions::{Mijhar, has_lines, shows};

/// Saved questions, those of them in the trash, dashboards, those of them in
/// the trash, cards and alerts.
const COUNTS: &str = "SELECT json_array( \
    (SELECT COUNT(*) FROM questions_all WHERE folder_id IS NOT NULL), \
    (SELECT COUNT(*) FROM questions_all WHERE trashed_at IS NOT NULL), \
    (SELECT COUNT(*) FROM dashboards_all), \
    (SELECT COUNT(*) FROM dashboards_all WHERE trashed_at IS NOT NULL), \
    (SELECT COUNT(*) FROM widgets), \
    (SELECT COUNT(*) FROM alerts))";

async fn counts(mijhar: &Mijhar) -> TestResult<String> {
    Ok(sqlx::query_scalar(COUNTS).fetch_one(&mijhar.pool).await?)
}

async fn dashboard(mijhar: &Mijhar, title: &str) -> TestResult<i64> {
    let id = sqlx::query_scalar("SELECT id FROM dashboards WHERE title = ?")
        .bind(title)
        .fetch_one(&mijhar.pool)
        .await?;
    Ok(id)
}

async fn question(mijhar: &Mijhar, title: &str) -> TestResult<i64> {
    let id = sqlx::query_scalar(
        "SELECT id FROM questions_all WHERE title = ? AND folder_id IS NOT NULL",
    )
    .bind(title)
    .fetch_one(&mijhar.pool)
    .await?;
    Ok(id)
}

#[tokio::test]
async fn what_is_in_the_trash_is_not_written_again_until_it_is_deleted_for_good() {
    let mijhar = Mijhar::new().await.unwrap();
    mijhar.import(&["--apply"]).unwrap();
    // Its one card goes first: a question a card shows stays out of the trash.
    let card = mijhar.cards("Board one").await.unwrap()["Single board"].id;
    widgets::delete(&mijhar.pool, card).await.unwrap();
    let single = question(&mijhar, "Single board").await.unwrap();
    let region = question(&mijhar, "Orders by region").await.unwrap();
    for id in [single, region] {
        trash::trash_question(&mijhar.pool, id).await.unwrap();
    }
    let four = dashboard(&mijhar, "Board four").await.unwrap();
    trash::trash_dashboard(&mijhar.pool, four).await.unwrap();
    let before = counts(&mijhar).await.unwrap();

    let report = mijhar.import(&["--apply"]).unwrap();

    assert_eq!(counts(&mijhar).await.unwrap(), before);
    has_lines(
        &report,
        &[
            "* أسئلة محفوظة جديدة: 0\n",
            "* أسئلة محفوظة موجودة من قبل: 9\n",
            "* لوحات جديدة: 0\n",
        ],
    );

    // A dashboard written now keeps a card of its own where its question is
    // in the trash.
    mijhar.rename("Board one", "Kept one").await.unwrap();
    let report = mijhar.import(&["--apply"]).unwrap();
    has_lines(
        &report,
        &[
            "* أسئلة محفوظة جديدة: 0\n",
            "* لوحات جديدة: 1\n",
            "  * «Single board» في لوحة «Board one»: سؤالها في المهملات",
        ],
    );
    let again = mijhar.cards("Board one").await.unwrap();
    assert_eq!(shows(&again["Single board"]), None);
    assert!(shows(&again["Total orders"]).is_some());
    for id in [single, region] {
        let held = trash::folder_of(&mijhar.pool, Kind::Question, id).await;
        assert!(held.is_ok(), "{held:?}");
    }

    for (kind, id) in [
        (Kind::Question, single),
        (Kind::Question, region),
        (Kind::Dashboard, four),
    ] {
        trash::purge(&mijhar.pool, kind, id).await.unwrap();
    }
    let report = mijhar.import(&["--apply"]).unwrap();
    has_lines(
        &report,
        &["* أسئلة محفوظة جديدة: 2\n", "* لوحات جديدة: 1\n"],
    );
    assert_eq!(mijhar.saved().await.unwrap().len(), 9);
    assert!(mijhar.cards("Board four").await.is_ok());
}

/// The alerts of the export watch cards of "Board one", which "Board two"
/// shows too. In the trash, the first keeps them to itself.
#[tokio::test]
async fn an_alert_of_a_trashed_dashboard_goes_to_no_other() {
    let mijhar = Mijhar::new().await.unwrap();
    mijhar.import(&["--apply"]).unwrap();
    let one = dashboard(&mijhar, "Board one").await.unwrap();
    trash::trash_dashboard(&mijhar.pool, one).await.unwrap();
    let before = counts(&mijhar).await.unwrap();

    let report = mijhar.import(&["--apply"]).unwrap();

    assert_eq!(counts(&mijhar).await.unwrap(), before);
    has_lines(
        &report,
        &[
            "* تنبيه «Total orders» (رقم 1): لوحته في المهملات",
            "* تنبيهات موجودة من قبل: 0\n",
        ],
    );
    assert!(alerts::list(&mijhar.pool, None).await.unwrap().is_empty());
}

/// 200 alerts on a dashboard in the trash leave no room for one more.
#[tokio::test]
async fn the_alerts_of_the_trash_count_against_their_limit() {
    let mijhar = Mijhar::new().await.unwrap();
    let input = folders::FolderInput {
        parent_id: None,
        name: "Mine".to_owned(),
        sort_order: 0,
    };
    let folder = folders::create(&mijhar.pool, &input).await.unwrap().id;
    sqlx::raw_sql(sqlx::AssertSqlSafe(format!(
        "INSERT INTO dashboards_all (id, folder_id, title) VALUES (900, {folder}, 'old'); \
         INSERT INTO widgets (id, dashboard_id, text_kind, body) VALUES (900, 900, 'text', 'x'); \
         WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200) \
         INSERT INTO alerts (widget_id, name, op, frequency, created_by) \
         SELECT 900, 'a' || i, 'rows', 'hourly', (SELECT MIN(id) FROM users) FROM n;"
    )))
    .execute(&mijhar.pool)
    .await
    .unwrap();
    trash::trash_dashboard(&mijhar.pool, 900).await.unwrap();

    let report = mijhar.import(&["--apply"]).unwrap();

    has_lines(&report, &["بلغ مِجهَر حده من هذا النوع"]);
    assert_eq!(alerts::count(&mijhar.pool).await.unwrap(), 200);
}
