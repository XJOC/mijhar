//! What the trash reaches beyond its own records: links, reports and alerts
//! of a trashed dashboard, the limits that count it, and the move lock.

mod common;
mod trash_common;

use bi_store::StoreError;
use bi_store::json_fields::PublicFilters;
use bi_store::repos::trash::{self, Kind};
use bi_store::repos::{alerts, favorites, locks, public_links, questions, reports, widgets};
use trash_common::{Place, alerts_on, at, board, not_found, place, saved, watched};

#[tokio::test]
async fn links_reports_and_alerts_are_read_through_their_dashboard() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let first = board(&pool, &place).await.unwrap();
    let second = board(&pool, &place).await.unwrap();
    // The trashed one has waited longer.
    let (report, alert) = watched(&pool, &place, first, "2026-12-01 08:00:00")
        .await
        .unwrap();
    let (live_report, live_alert) = watched(&pool, &place, second, "2026-12-02 08:00:00")
        .await
        .unwrap();
    let hash = "a".repeat(64);
    public_links::create(&pool, first.0, &hash, &PublicFilters::default(), place.user)
        .await
        .unwrap();
    trash::trash_dashboard(&pool, first.0).await.unwrap();

    assert!(
        public_links::find_by_hash(&pool, &hash)
            .await
            .unwrap()
            .is_none()
    );
    assert!(public_links::list(&pool, None).await.unwrap().is_empty());
    assert!(not_found(reports::get(&pool, report).await));
    assert!(not_found(alerts::get(&pool, alert).await));
    let listed = reports::list(&pool).await.unwrap();
    assert_eq!(
        listed.iter().map(|r| r.id).collect::<Vec<_>>(),
        [live_report]
    );
    let listed = alerts::list(&pool, None).await.unwrap();
    assert_eq!(
        listed.iter().map(|a| a.id).collect::<Vec<_>>(),
        [live_alert]
    );
    // Left out before the limit, so it keeps no other waiting.
    let now = at("2026-12-03 08:00:00").unwrap();
    let due = reports::due(&pool, now, 1).await.unwrap();
    assert_eq!(due.iter().map(|d| d.id).collect::<Vec<_>>(), [live_report]);
    let due = alerts::due(&pool, now, 1).await.unwrap();
    assert_eq!(due.iter().map(|d| d.id).collect::<Vec<_>>(), [live_alert]);
    // The limits still count them.
    assert_eq!(reports::count(&pool).await.unwrap(), 2);
    assert_eq!(alerts::count(&pool).await.unwrap(), 2);

    trash::restore(&pool, Kind::Dashboard, first.0)
        .await
        .unwrap();
    assert!(
        public_links::find_by_hash(&pool, &hash)
            .await
            .unwrap()
            .is_some()
    );
    assert_eq!(reports::due(&pool, now, 1).await.unwrap()[0].id, report);
    assert_eq!(alerts::due(&pool, now, 1).await.unwrap()[0].id, alert);
}

#[tokio::test]
async fn the_favorite_limit_counts_what_the_user_can_see() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let mut ids = Vec::new();
    for _ in 0..=favorites::MAX_PER_USER {
        ids.push(common::dashboard(&pool, place.folder).await.unwrap());
    }
    let (last, first) = ids.split_last().unwrap();
    for id in first {
        favorites::add(&pool, place.user, *id).await.unwrap();
    }
    assert!(matches!(
        favorites::add(&pool, place.user, *last).await,
        Err(favorites::FavoriteError::Full)
    ));
    trash::trash_dashboard(&pool, first[0]).await.unwrap();
    favorites::add(&pool, place.user, *last).await.unwrap();
    // Restored, the favorite is back, one past the limit.
    trash::restore(&pool, Kind::Dashboard, first[0])
        .await
        .unwrap();
    assert_eq!(favorites::ids(&pool, place.user).await.unwrap().len(), 51);
}

#[tokio::test]
async fn the_limit_on_saved_questions_counts_the_trash() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    sqlx::query(
        "INSERT INTO questions_all (folder_id, project_id, title, chart_type, sql_query, \
             trashed_at) \
         WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?3) \
         SELECT ?1, ?2, 'q' || i, 'table', 'SELECT 1', \
             CASE WHEN i % 2 = 0 THEN datetime('now') END FROM n",
    )
    .bind(place.folder)
    .bind(place.database)
    .bind(questions::MAX_SAVED)
    .execute(&pool)
    .await
    .unwrap();
    let (dashboard, widget) = board(&pool, &place).await.unwrap();
    assert!(saved(&pool, &place, "one more").await.is_err());
    // Nor does a card's own question become a saved one.
    let refused = questions::save_card(&pool, widget, place.folder, &[]).await;
    assert!(matches!(refused, Err(StoreError::Conflict)), "{refused:?}");
    assert!(widgets::list(&pool, dashboard).await.unwrap().len() == 1);
}

/// A folder moves with what is in the trash, which may be restored there.
#[tokio::test]
async fn the_move_lock_reads_the_trash() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let (dashboard, widget) = board(&pool, &place).await.unwrap();
    let hash = "b".repeat(64);
    public_links::create(
        &pool,
        dashboard,
        &hash,
        &PublicFilters::default(),
        place.user,
    )
    .await
    .unwrap();
    let other = common::project(&pool, "other").await.unwrap().id;
    let question = saved(
        &pool,
        &Place {
            database: other,
            ..place
        },
        "q",
    )
    .await
    .unwrap();
    alerts_on(&pool, &place, widget).await.unwrap();
    let live = locks::in_folders(&pool, &[place.folder]).await.unwrap();
    trash::trash_dashboard(&pool, dashboard).await.unwrap();
    trash::trash_question(&pool, question).await.unwrap();
    let trashed = locks::in_folders(&pool, &[place.folder]).await.unwrap();
    assert_eq!(trashed, live);
    assert!(trashed.public_link);
    assert_eq!(trashed.sql_databases, [place.database, other]);

    // The lock of the dashboard itself, which restoring asks about.
    let held = locks::of_dashboard(&pool, dashboard).await.unwrap();
    assert!(held.public_link && held.alert_cards.len() == 1);
}
