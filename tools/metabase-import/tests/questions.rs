//! Metabase questions as saved questions (plan 2.33): one per card in its
//! collection's folder, placed by every dashboard card that reads the same.
//!
//! `fixtures/questions`: a SQL question on two dashboards and one on none; a
//! builder question whose dashboards map two filters that fit together and,
//! on a third, one that does not; one more kept apart because another card
//! of its dashboard has a filter by the same name; personal cards; two
//! questions with one title; and alerts on two shared cards.

mod common;

use bi_store::repos::{alerts, questions};
use common::questions::{Mijhar, has_lines, shows};

const MONTH: &str = "CAST(DATE_FORMAT(`orders`.`created_at`, '%Y-%m-01') AS DATE)";

#[tokio::test]
async fn every_card_outside_a_personal_collection_is_saved_in_its_folder() {
    let mijhar = Mijhar::new().await.unwrap();
    mijhar.import(&["--apply"]).unwrap();
    let saved = mijhar.saved().await.unwrap();
    let names: Vec<_> = saved.iter().map(|(name, _)| name.as_str()).collect();
    assert_eq!(
        names,
        [
            "تحليلاتنا / Draft numbers",
            "Sales / Filtered",
            "Sales / Orders by month",
            "Sales / Orders by region",
            "Sales / Single board",
            "Sales / Status share",
            "Sales / Total orders",
            "Sales / Twin",
            "Sales / Twin",
        ]
    );
    let question = |name: &str| &saved.iter().find(|(held, _)| held == name).unwrap().1;
    // Both twins, each with its own SQL.
    assert_eq!(saved[7].1.sql_query, "SELECT 6 AS n");
    assert_eq!(saved[8].1.sql_query, "SELECT 7 AS n");
    assert!(question("تحليلاتنا / Draft numbers").filters.is_empty());
    // A builder question on no dashboard keeps its definition.
    let region = question("Sales / Orders by region");
    let definition = serde_json::to_value(&region.builder).unwrap();
    assert_eq!(definition["joins"][0]["table"], "customers");
    assert_eq!(definition["joins"][0]["kind"], "left");
}

#[tokio::test]
async fn dashboard_cards_that_read_the_same_show_one_question() {
    let mijhar = Mijhar::new().await.unwrap();
    mijhar.import(&["--apply"]).unwrap();
    let one = mijhar.cards("Board one").await.unwrap();
    let two = mijhar.cards("Board two").await.unwrap();

    // A SQL question on two dashboards: one question, two cards.
    let total = &one["Total orders"];
    assert!(shows(total).is_some());
    assert_eq!(shows(total), shows(&two["Total orders"]));

    // A builder question mapped to a date on one and to the status on the
    // other: one SQL with both, and each dashboard gets only its own filter.
    let month = &one["Orders by month"];
    assert_eq!(shows(month), shows(&two["Orders by month"]));
    for block in [
        "{{date_range_from}}",
        "{{date_range_to}}",
        "IN ({{status}})",
    ] {
        assert!(month.sql_query.contains(block), "{}", month.sql_query);
    }
    assert_eq!(
        mijhar.filters("Board one").await.unwrap(),
        ["city", "date_range_from", "date_range_to"]
    );
    assert_eq!(
        mijhar.filters("Board two").await.unwrap(),
        ["city", "status"]
    );

    // The question's own filters are those of the dashboards that share it.
    let id = shows(month).unwrap();
    let question = questions::get(&mijhar.pool, id).await.unwrap();
    let filters: Vec<_> = question
        .filters
        .iter()
        .map(|f| (f.name.as_str(), f.label.as_str(), f.range_to.as_deref()))
        .collect();
    assert_eq!(
        filters,
        [
            ("date_range_from", "Date (من)", Some("date_range_to")),
            ("date_range_to", "Date (إلى)", None),
            ("status", "Status", None),
        ]
    );
}

#[tokio::test]
async fn a_card_that_would_read_other_numbers_keeps_its_own_question() {
    let mijhar = Mijhar::new().await.unwrap();
    let report = mijhar.import(&["--apply"]).unwrap();

    // The same filter name on another column.
    let shipped = &mijhar.cards("Board three").await.unwrap()["Orders by month"];
    assert_eq!(shows(shipped), None);
    assert!(shipped.sql_query.contains("`orders`.`shipped_at` >="));
    assert!(!shipped.sql_query.contains("{{status}}"));

    // Unmapped here, where another card brings a filter by that name.
    let four = mijhar.cards("Board four").await.unwrap();
    assert_eq!(shows(&four["Status share"]), None);
    assert!(!four["Status share"].sql_query.contains("[["));
    assert!(shows(&four["Filtered"]).is_some());

    // A card of a personal collection is never saved.
    let one = mijhar.cards("Board one").await.unwrap();
    assert_eq!(shows(&one["Personal numbers"]), None);

    has_lines(
        &report,
        &[
            "* أسئلة محفوظة جديدة: 9\n",
            "* مشتركة في أكثر من لوحة: 2\n",
            "* لا تعرضها أي لوحة: 4\n",
            "* بطاقات على اللوحات بقيت خاصة: 2\n",
            "  * «Orders by month» في لوحة «Board three»: ربط فلاترها يخالف ربط بطاقة قبلها",
            "  * «Status share» في لوحة «Board four»: في إحدى اللوحات فلتر باسم متغير",
            "* بطاقة رقم 5 «Personal alone»: في مجموعة شخصية، ولا لوحة منقولة تعرضها\n",
        ],
    );
    assert!(!report.contains("Sam Fake"), "{report}");
    assert!(!report.contains("ليست في أي لوحة"), "{report}");
}

/// One dashboard: the union is its own mapping, so the SQL is the one a
/// card of its own had.
#[tokio::test]
async fn a_question_on_one_dashboard_reads_the_sql_its_card_would() {
    let mijhar = Mijhar::new().await.unwrap();
    mijhar.import(&["--apply"]).unwrap();
    let one = mijhar.cards("Board one").await.unwrap();
    let card = &one["Single board"];
    assert!(shows(card).is_some());
    let sql = format!(
        "SELECT {MONTH} AS `created_at`, COUNT(*) AS `count`\nFROM `orders`\n\
         WHERE 1 = 1 [[AND `orders`.`created_at` >= {{{{date_range_from}}}}]] \
         [[AND `orders`.`created_at` < {{{{date_range_to}}}} + INTERVAL 1 DAY]]\n\
         GROUP BY {MONTH}\nORDER BY {MONTH}"
    );
    assert_eq!(card.sql_query, sql);
}

#[tokio::test]
async fn alerts_watch_the_cards_of_shared_questions() {
    let mijhar = Mijhar::new().await.unwrap();
    mijhar.import(&["--apply"]).unwrap();
    let one = mijhar.cards("Board one").await.unwrap();
    let mut watched: Vec<_> = alerts::list(&mijhar.pool, None)
        .await
        .unwrap()
        .into_iter()
        .map(|alert| alert.widget_id)
        .collect();
    watched.sort_unstable();
    let mut expected = vec![one["Total orders"].id, one["Orders by month"].id];
    expected.sort_unstable();
    assert_eq!(watched, expected);
}

#[tokio::test]
async fn a_dry_run_writes_no_question() {
    let mijhar = Mijhar::new().await.unwrap();
    let report = mijhar.import(&[]).unwrap();
    has_lines(
        &report,
        &[
            "* أسئلة محفوظة جديدة: 9\n",
            "* «Sales» (جديد): 4، أسئلة: 8\n",
        ],
    );
    assert!(mijhar.saved().await.unwrap().is_empty());
}
