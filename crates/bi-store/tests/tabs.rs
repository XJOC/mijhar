//! The tabs rule: a dashboard has none, or two or more, and every operation
//! keeps it so in one transaction.

mod common;

use bi_store::StoreError;
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Tab};
use bi_store::repos::tabs::{self, TabError};
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;

struct Place {
    folder_id: i64,
    dashboard_id: i64,
}

async fn place(pool: &SqlitePool) -> common::TestResult<Place> {
    common::project(pool, "sales").await?;
    let folder = common::folder(pool, "F").await?;
    let dashboard_id = common::dashboard(pool, folder.id).await?;
    Ok(Place {
        folder_id: folder.id,
        dashboard_id,
    })
}

fn card_input(title: &str, position: i64, tab_id: Option<i64>) -> WidgetInput {
    WidgetInput {
        question_id: None,
        builder: None,
        tab_id,
        title: title.to_owned(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 1".to_owned(),
        body: None,
        visual_config: VisualConfig::default(),
        position,
        width: 2,
        height: 2,
        project_id: Some(1),
        rows_sql: None,
    }
}

async fn card(
    pool: &SqlitePool,
    dashboard_id: i64,
    title: &str,
    position: i64,
    tab_id: Option<i64>,
) -> common::TestResult<i64> {
    let input = card_input(title, position, tab_id);
    Ok(widgets::create(pool, dashboard_id, &input).await?.id)
}

/// (name, position) of the dashboard's tabs, in the order they are listed.
async fn names(pool: &SqlitePool, dashboard_id: i64) -> common::TestResult<Vec<(String, i64)>> {
    let listed = tabs::list(pool, dashboard_id).await?;
    Ok(listed.into_iter().map(|t| (t.name, t.position)).collect())
}

/// (title, tab id) of the dashboard's cards in grid order.
async fn cards(
    pool: &SqlitePool,
    dashboard_id: i64,
) -> common::TestResult<Vec<(String, Option<i64>)>> {
    let listed = widgets::list(pool, dashboard_id).await?;
    Ok(listed.into_iter().map(|w| (w.title, w.tab_id)).collect())
}

fn tab_named(listed: &[Tab], name: &str) -> common::TestResult<i64> {
    let tab = listed.iter().find(|t| t.name == name);
    Ok(tab.ok_or("no such tab")?.id)
}

fn refused<T: std::fmt::Debug>(result: Result<T, TabError>) -> bool {
    matches!(result, Err(TabError::Refused(_)))
}

/// A dashboard with tabs A, B and C and one card in each: a1 (position 0, A),
/// b1 (1, B), c1 (2, C) and a2 (3, A).
async fn three_tabs(pool: &SqlitePool) -> common::TestResult<(Place, Vec<Tab>)> {
    let place = place(pool).await?;
    tabs::add(pool, place.dashboard_id, "B", Some("A")).await?;
    tabs::add(pool, place.dashboard_id, "C", None).await?;
    let listed = tabs::list(pool, place.dashboard_id).await?;
    for (title, position, tab) in [
        ("a1", 0, "A"),
        ("b1", 1, "B"),
        ("c1", 2, "C"),
        ("a2", 3, "A"),
    ] {
        card(
            pool,
            place.dashboard_id,
            title,
            position,
            Some(tab_named(&listed, tab)?),
        )
        .await?;
    }
    Ok((place, listed))
}

#[tokio::test]
async fn the_first_two_tabs_are_made_together_and_take_every_card() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    for (title, position) in [("x", 0), ("y", 1), ("z", 2)] {
        card(&pool, place.dashboard_id, title, position, None)
            .await
            .unwrap();
    }

    let created = tabs::add(&pool, place.dashboard_id, "Second", Some("First"))
        .await
        .unwrap();
    assert_eq!(
        (
            created.name.as_str(),
            created.position,
            created.dashboard_id
        ),
        ("Second", 1, place.dashboard_id)
    );
    let listed = tabs::list(&pool, place.dashboard_id).await.unwrap();
    assert_eq!(
        names(&pool, place.dashboard_id).await.unwrap(),
        [("First".to_owned(), 0), ("Second".to_owned(), 1)]
    );
    let first = tab_named(&listed, "First").unwrap();
    assert_eq!(
        cards(&pool, place.dashboard_id).await.unwrap(),
        [
            ("x".to_owned(), Some(first)),
            ("y".to_owned(), Some(first)),
            ("z".to_owned(), Some(first))
        ]
    );
}

#[tokio::test]
async fn a_later_tab_goes_last() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (place, _tabs) = three_tabs(&pool).await.unwrap();
    let created = tabs::add(&pool, place.dashboard_id, "D", None)
        .await
        .unwrap();
    assert_eq!(created.position, 3);
    let order: Vec<_> = names(&pool, place.dashboard_id)
        .await
        .unwrap()
        .into_iter()
        .map(|(name, _)| name)
        .collect();
    assert_eq!(order, ["A", "B", "C", "D"]);
}

#[tokio::test]
async fn first_name_is_for_a_dashboard_without_tabs_only() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    card(&pool, place.dashboard_id, "x", 0, None).await.unwrap();

    assert!(refused(
        tabs::add(&pool, place.dashboard_id, "Only", None).await
    ));
    assert!(names(&pool, place.dashboard_id).await.unwrap().is_empty());

    tabs::add(&pool, place.dashboard_id, "B", Some("A"))
        .await
        .unwrap();
    assert!(refused(
        tabs::add(&pool, place.dashboard_id, "C", Some("D")).await
    ));
    assert_eq!(names(&pool, place.dashboard_id).await.unwrap().len(), 2);
}

#[tokio::test]
async fn a_repeated_name_is_a_conflict_and_leaves_nothing_behind() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    card(&pool, place.dashboard_id, "x", 0, None).await.unwrap();

    // The same name twice in the first pair: the second insert fails after the first.
    let same = tabs::add(&pool, place.dashboard_id, "A", Some("A")).await;
    assert!(matches!(same, Err(TabError::Store(StoreError::Conflict))));
    assert!(names(&pool, place.dashboard_id).await.unwrap().is_empty());
    assert_eq!(
        cards(&pool, place.dashboard_id).await.unwrap(),
        [("x".to_owned(), None)]
    );

    tabs::add(&pool, place.dashboard_id, "B", Some("A"))
        .await
        .unwrap();
    let again = tabs::add(&pool, place.dashboard_id, "A", None).await;
    assert!(matches!(again, Err(TabError::Store(StoreError::Conflict))));
    assert_eq!(names(&pool, place.dashboard_id).await.unwrap().len(), 2);

    // Another dashboard may use the same names.
    let other = common::dashboard(&pool, place.folder_id).await.unwrap();
    tabs::add(&pool, other, "B", Some("A")).await.unwrap();
}

#[tokio::test]
async fn a_missing_dashboard_is_not_found() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    for first in [Some("A"), None] {
        let result = tabs::add(&pool, 999, "B", first).await;
        assert!(matches!(result, Err(TabError::Store(StoreError::NotFound))));
    }
}

#[tokio::test]
async fn a_name_outside_one_to_sixty_characters_fails_the_schema() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let long = "x".repeat(61);
    for bad in ["", "   ", long.as_str()] {
        let result = tabs::add(&pool, place.dashboard_id, bad, Some("A")).await;
        assert!(
            matches!(result, Err(TabError::Store(StoreError::Database(_)))),
            "{bad:?}"
        );
    }
    assert!(names(&pool, place.dashboard_id).await.unwrap().is_empty());
    let longest = "x".repeat(60);
    tabs::add(&pool, place.dashboard_id, &longest, Some("A"))
        .await
        .unwrap();
}

#[tokio::test]
async fn renaming_and_moving_renumbers_the_others_around_it() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (place, listed) = three_tabs(&pool).await.unwrap();
    let c = tab_named(&listed, "C").unwrap();

    let moved = tabs::update(&pool, c, "C2", 0).await.unwrap();
    assert_eq!((moved.name.as_str(), moved.position), ("C2", 0));
    assert_eq!(
        names(&pool, place.dashboard_id).await.unwrap(),
        [
            ("C2".to_owned(), 0),
            ("A".to_owned(), 1),
            ("B".to_owned(), 2)
        ]
    );

    let last = tabs::update(&pool, c, "C2", 2).await.unwrap();
    assert_eq!(last.position, 2);
    assert_eq!(
        names(&pool, place.dashboard_id).await.unwrap(),
        [
            ("A".to_owned(), 0),
            ("B".to_owned(), 1),
            ("C2".to_owned(), 2)
        ]
    );

    // A place past the end is the end.
    let a = tab_named(&listed, "A").unwrap();
    let clamped = tabs::update(&pool, a, "A", 99).await.unwrap();
    assert_eq!(clamped.position, 2);
    assert_eq!(
        names(&pool, place.dashboard_id).await.unwrap(),
        [
            ("B".to_owned(), 0),
            ("C2".to_owned(), 1),
            ("A".to_owned(), 2)
        ]
    );
}

#[tokio::test]
async fn a_rename_to_a_sibling_name_is_a_conflict_and_changes_nothing() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (place, listed) = three_tabs(&pool).await.unwrap();
    let before = names(&pool, place.dashboard_id).await.unwrap();

    let result = tabs::update(&pool, tab_named(&listed, "C").unwrap(), "A", 0).await;
    assert!(matches!(result, Err(StoreError::Conflict)));
    assert_eq!(names(&pool, place.dashboard_id).await.unwrap(), before);

    // Keeping its own name is no conflict.
    tabs::update(&pool, tab_named(&listed, "C").unwrap(), "C", 1)
        .await
        .unwrap();
    assert!(matches!(
        tabs::update(&pool, 999, "X", 0).await,
        Err(StoreError::NotFound)
    ));
}

#[tokio::test]
async fn deleting_with_a_target_appends_its_cards_to_the_end_of_the_target() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (place, listed) = three_tabs(&pool).await.unwrap();
    let (a, b, c) = (
        tab_named(&listed, "A").unwrap(),
        tab_named(&listed, "B").unwrap(),
        tab_named(&listed, "C").unwrap(),
    );

    let dashboard = tabs::delete(&pool, a, Some(b)).await.unwrap();
    assert_eq!(dashboard, place.dashboard_id);
    assert_eq!(
        names(&pool, place.dashboard_id).await.unwrap(),
        [("B".to_owned(), 0), ("C".to_owned(), 1)]
    );
    // The moved cards keep their order and come after what B already held;
    // a position orders the whole dashboard, so only the tab's own order counts.
    let in_b: Vec<_> = cards(&pool, place.dashboard_id)
        .await
        .unwrap()
        .into_iter()
        .filter(|(_, tab)| *tab == Some(b))
        .map(|(title, _)| title)
        .collect();
    assert_eq!(in_b, ["b1", "a1", "a2"]);
    let in_c: Vec<_> = cards(&pool, place.dashboard_id)
        .await
        .unwrap()
        .into_iter()
        .filter(|(_, tab)| *tab == Some(c))
        .map(|(title, _)| title)
        .collect();
    assert_eq!(in_c, ["c1"]);
}

#[tokio::test]
async fn deleting_without_a_target_deletes_its_cards_and_clears_their_log_links() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (place, listed) = three_tabs(&pool).await.unwrap();
    let c = tab_named(&listed, "C").unwrap();
    let project: i64 = sqlx::query_scalar("SELECT id FROM projects")
        .fetch_one(&pool)
        .await
        .unwrap();
    let c1: i64 = sqlx::query_scalar("SELECT id FROM cards WHERE title = 'c1'")
        .fetch_one(&pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO query_logs (project_id, widget_id, source, duration_ms, status) \
         VALUES (?, ?, 'dashboard', 5, 'ok')",
    )
    .bind(project)
    .bind(c1)
    .execute(&pool)
    .await
    .unwrap();

    tabs::delete(&pool, c, None).await.unwrap();
    assert_eq!(names(&pool, place.dashboard_id).await.unwrap().len(), 2);
    let titles: Vec<_> = cards(&pool, place.dashboard_id)
        .await
        .unwrap()
        .into_iter()
        .map(|(title, _)| title)
        .collect();
    assert_eq!(titles, ["a1", "b1", "a2"]);
    let linked: Option<i64> = sqlx::query_scalar("SELECT widget_id FROM query_logs")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(linked, None);
}

#[tokio::test]
async fn deleting_one_of_two_tabs_deletes_the_other_and_keeps_its_cards_without_a_tab() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    tabs::add(&pool, place.dashboard_id, "B", Some("A"))
        .await
        .unwrap();
    let listed = tabs::list(&pool, place.dashboard_id).await.unwrap();
    let (a, b) = (
        tab_named(&listed, "A").unwrap(),
        tab_named(&listed, "B").unwrap(),
    );
    for (title, position, tab) in [("a1", 0, a), ("b1", 1, b), ("a2", 2, a), ("b2", 3, b)] {
        card(&pool, place.dashboard_id, title, position, Some(tab))
            .await
            .unwrap();
    }

    tabs::delete(&pool, a, None).await.unwrap();
    assert!(names(&pool, place.dashboard_id).await.unwrap().is_empty());
    assert_eq!(
        cards(&pool, place.dashboard_id).await.unwrap(),
        [("b1".to_owned(), None), ("b2".to_owned(), None)]
    );
}

#[tokio::test]
async fn deleting_one_of_two_tabs_with_a_target_keeps_every_card_without_a_tab() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    tabs::add(&pool, place.dashboard_id, "B", Some("A"))
        .await
        .unwrap();
    let listed = tabs::list(&pool, place.dashboard_id).await.unwrap();
    let (a, b) = (
        tab_named(&listed, "A").unwrap(),
        tab_named(&listed, "B").unwrap(),
    );
    for (title, position, tab) in [("a1", 0, a), ("b1", 1, b), ("a2", 2, a)] {
        card(&pool, place.dashboard_id, title, position, Some(tab))
            .await
            .unwrap();
    }

    tabs::delete(&pool, b, Some(a)).await.unwrap();
    assert!(names(&pool, place.dashboard_id).await.unwrap().is_empty());
    assert_eq!(
        cards(&pool, place.dashboard_id).await.unwrap(),
        [
            ("a1".to_owned(), None),
            ("a2".to_owned(), None),
            ("b1".to_owned(), None)
        ]
    );
}

#[tokio::test]
async fn a_target_that_is_not_another_tab_of_the_dashboard_is_refused_and_nothing_moves() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (place, listed) = three_tabs(&pool).await.unwrap();
    let a = tab_named(&listed, "A").unwrap();
    let other = common::dashboard(&pool, place.folder_id).await.unwrap();
    tabs::add(&pool, other, "Z", Some("Y")).await.unwrap();
    let foreign = tabs::list(&pool, other).await.unwrap()[0].id;
    let before = cards(&pool, place.dashboard_id).await.unwrap();

    for target in [a, foreign, 999] {
        assert!(
            refused(tabs::delete(&pool, a, Some(target)).await),
            "{target}"
        );
    }
    assert_eq!(names(&pool, place.dashboard_id).await.unwrap().len(), 3);
    assert_eq!(cards(&pool, place.dashboard_id).await.unwrap(), before);
    assert!(matches!(
        tabs::delete(&pool, 999, None).await,
        Err(TabError::Store(StoreError::NotFound))
    ));
}

#[tokio::test]
async fn deleting_a_dashboard_deletes_its_tabs_and_their_cards() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (place, _listed) = three_tabs(&pool).await.unwrap();

    bi_store::repos::dashboards::delete(&pool, place.dashboard_id)
        .await
        .unwrap();
    let tabs_left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM dashboard_tabs")
        .fetch_one(&pool)
        .await
        .unwrap();
    let cards_left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM widgets")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!((tabs_left, cards_left), (0, 0));
}

#[tokio::test]
async fn a_card_takes_a_tab_of_its_own_dashboard_when_it_has_tabs_and_none_when_it_has_none() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (place, listed) = three_tabs(&pool).await.unwrap();
    let bare = common::dashboard(&pool, place.folder_id).await.unwrap();
    let a = tab_named(&listed, "A").unwrap();
    let spare = |tab| card_input("x", 9, tab);

    let fits = widgets::create(&pool, place.dashboard_id, &spare(Some(a))).await;
    assert!(fits.is_ok());
    let outside = widgets::create(&pool, place.dashboard_id, &spare(None)).await;
    assert!(refused(outside));
    let unknown = widgets::create(&pool, place.dashboard_id, &spare(Some(999))).await;
    assert!(refused(unknown));
    // A tab that exists, of another dashboard.
    let foreign = widgets::create(&pool, bare, &spare(Some(a))).await;
    assert!(refused(foreign));
    let plain = widgets::create(&pool, bare, &spare(None)).await;
    assert!(plain.is_ok());

    // An update is held to the same rule, and a refused one changes nothing.
    let id = card(&pool, place.dashboard_id, "moved", 8, Some(a))
        .await
        .unwrap();
    let before = cards(&pool, place.dashboard_id).await.unwrap();
    for tab in [None, Some(999)] {
        let result = widgets::update(&pool, id, &card_input("changed", 8, tab)).await;
        assert!(refused(result), "{tab:?}");
    }
    assert_eq!(cards(&pool, place.dashboard_id).await.unwrap(), before);
    let b = tab_named(&listed, "B").unwrap();
    let moved = widgets::update(&pool, id, &card_input("moved", 8, Some(b)))
        .await
        .unwrap();
    assert_eq!(moved.tab_id, Some(b));
    let on_bare = card(&pool, bare, "plain", 0, None).await.unwrap();
    let result = widgets::update(&pool, on_bare, &card_input("plain", 0, Some(a))).await;
    assert!(refused(result));
}

/// A card prepared while the dashboard had no tabs and saved after it got
/// them is refused, and no row stays behind (the check and the save are one
/// transaction).
#[tokio::test]
async fn a_card_saved_after_the_dashboard_got_tabs_is_refused_and_leaves_no_row() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let old = card(&pool, place.dashboard_id, "old", 0, None)
        .await
        .unwrap();
    tabs::add(&pool, place.dashboard_id, "B", Some("A"))
        .await
        .unwrap();
    let before = cards(&pool, place.dashboard_id).await.unwrap();

    let late = widgets::create(&pool, place.dashboard_id, &card_input("late", 1, None)).await;
    assert!(refused(late));
    let edit = widgets::update(&pool, old, &card_input("old", 0, None)).await;
    assert!(refused(edit));
    assert_eq!(cards(&pool, place.dashboard_id).await.unwrap(), before);
}

/// Another admin's change to the tabs, not yet committed, holds the write
/// lock. The save waits for it and then judges the card by the tabs it
/// finds; it must not decide on the tabs it saw before the wait.
#[tokio::test]
async fn a_card_save_waits_for_a_tabs_change_under_way_and_then_sees_its_tabs() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let mut other = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    sqlx::query(
        "INSERT INTO dashboard_tabs (dashboard_id, name, position) VALUES (?1, 'A', 0), (?1, 'B', 1)",
    )
    .bind(place.dashboard_id)
    .execute(&mut *other)
    .await
    .unwrap();

    let saving = {
        let pool = pool.clone();
        let input = card_input("late", 0, None);
        tokio::spawn(async move { widgets::create(&pool, place.dashboard_id, &input).await })
    };
    tokio::time::sleep(std::time::Duration::from_millis(200)).await;
    assert!(!saving.is_finished(), "the save did not wait for the lock");
    other.commit().await.unwrap();

    assert!(refused(saving.await.unwrap()));
    assert!(cards(&pool, place.dashboard_id).await.unwrap().is_empty());
}
