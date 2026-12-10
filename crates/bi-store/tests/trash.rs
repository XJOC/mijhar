//! The trash (plan 2.37): moving there and back, what only a trashed record
//! may have done to it, and the list of it.

mod common;
mod trash_common;

use bi_store::StoreError;
use bi_store::repos::tabs::TabError;
use bi_store::repos::trash::{self, Kind};
use bi_store::repos::widgets::{self, WidgetInput};
use bi_store::repos::{dashboards, locks, questions};
use trash_common::{alerts_on, board, card, not_found, place, saved};

#[tokio::test]
async fn a_dashboard_moves_there_and_back_as_it_was() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let (id, widget) = board(&pool, &place).await.unwrap();
    sqlx::query("UPDATE dashboards_all SET updated_at = '2026-01-02 03:04:05' WHERE id = ?")
        .bind(id)
        .execute(&pool)
        .await
        .unwrap();
    let before = dashboards::get(&pool, id).await.unwrap();

    // Only what is in the trash is restored or deleted for good.
    assert!(not_found(trash::restore(&pool, Kind::Dashboard, id).await));
    assert!(not_found(trash::purge(&pool, Kind::Dashboard, id).await));
    assert!(not_found(
        trash::folder_of(&pool, Kind::Dashboard, id).await
    ));

    trash::trash_dashboard(&pool, id).await.unwrap();
    assert!(not_found(trash::trash_dashboard(&pool, id).await));
    assert!(not_found(dashboards::get(&pool, id).await));
    assert!(
        dashboards::list(&pool, place.folder)
            .await
            .unwrap()
            .is_empty()
    );
    assert!(not_found(widgets::get(&pool, widget).await));
    let folder = trash::folder_of(&pool, Kind::Dashboard, id).await.unwrap();
    assert_eq!(folder, place.folder);
    let titles = trash::dashboard_titles(&pool).await.unwrap();
    assert_eq!(titles, [(place.folder, "d".to_owned())]);

    trash::restore(&pool, Kind::Dashboard, id).await.unwrap();
    assert_eq!(dashboards::get(&pool, id).await.unwrap(), before);
    assert!(widgets::get(&pool, widget).await.is_ok());
}

#[tokio::test]
async fn nothing_is_written_on_a_trashed_dashboard() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let (id, widget) = board(&pool, &place).await.unwrap();
    let question = saved(&pool, &place, "q").await.unwrap();
    let input = dashboards::DashboardInput {
        title: "new".to_owned(),
        description: String::new(),
        filters: Vec::new(),
    };
    trash::trash_dashboard(&pool, id).await.unwrap();

    assert!(not_found(
        dashboards::update(&pool, id, place.folder, &input).await
    ));
    let own = widgets::create(&pool, id, &card(&place)).await;
    let placed = WidgetInput::placing(question, None, 1, 2, 2);
    let copied = questions::add_to_dashboard(&pool, id, &placed, &[]).await;
    for result in [own, copied] {
        assert!(
            matches!(result, Err(TabError::Store(StoreError::NotFound))),
            "{result:?}"
        );
    }
    assert!(not_found(widgets::delete(&pool, widget).await));
    let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM widgets")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(left, 1);
}

#[tokio::test]
async fn a_question_a_card_shows_stays_out_of_the_trash() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let (dashboard, own_card) = board(&pool, &place).await.unwrap();
    let question = saved(&pool, &place, "q").await.unwrap();
    let placed = WidgetInput::placing(question, None, 1, 2, 2);
    let shown = widgets::create(&pool, dashboard, &placed).await.unwrap();
    let in_use = |result| matches!(result, Err(StoreError::QuestionInUse));
    assert!(in_use(trash::trash_question(&pool, question).await));
    trash::trash_dashboard(&pool, dashboard).await.unwrap();
    assert!(in_use(trash::trash_question(&pool, question).await));
    let on = questions::dashboards_of(&pool, question).await.unwrap();
    assert_eq!((on.dashboards.len(), on.trashed), (0, 1));

    // A card's own question is the card's, and never goes there alone.
    let own: i64 = sqlx::query_scalar("SELECT question_id FROM widgets WHERE id = ?")
        .bind(own_card)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(not_found(trash::trash_question(&pool, own).await));

    trash::restore(&pool, Kind::Dashboard, dashboard)
        .await
        .unwrap();
    widgets::delete(&pool, shown.id).await.unwrap();
    trash::trash_question(&pool, question).await.unwrap();
    assert!(not_found(trash::trash_question(&pool, question).await));
    assert!(not_found(questions::get(&pool, question).await));
    assert!(
        questions::list(&pool, &[place.folder])
            .await
            .unwrap()
            .is_empty()
    );
    // No card places it from there.
    let refused = widgets::create(&pool, dashboard, &placed).await;
    assert!(
        matches!(refused, Err(TabError::Store(StoreError::InvalidInput))),
        "{refused:?}"
    );
    let held = trash::questions(&pool).await.unwrap();
    assert_eq!((held.len(), held[0].title.as_str()), (1, "q"));

    trash::purge(&pool, Kind::Question, question).await.unwrap();
    assert!(trash::questions(&pool).await.unwrap().is_empty());
}

#[tokio::test]
async fn the_list_carries_what_holds_each_deletion() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let (watched_board, widget) = board(&pool, &place).await.unwrap();
    alerts_on(&pool, &place, widget).await.unwrap();
    alerts_on(&pool, &place, widget).await.unwrap();
    let (plain, _) = board(&pool, &place).await.unwrap();
    let question = saved(&pool, &place, "q").await.unwrap();
    for id in [watched_board, plain] {
        trash::trash_dashboard(&pool, id).await.unwrap();
    }
    trash::trash_question(&pool, question).await.unwrap();

    let entries = trash::list(&pool, &[place.folder], 10).await.unwrap();
    assert_eq!(entries.len(), 3);
    let of = |kind, id| {
        entries
            .iter()
            .find(|entry| entry.kind == kind && entry.id == id)
            .unwrap()
    };
    let held = &of(Kind::Dashboard, watched_board).locks;
    assert_eq!(
        held.alert_cards,
        [locks::AlertCard {
            widget_id: widget,
            tab_id: None
        }]
    );
    assert!(!held.public_link && !held.schedule);
    assert_eq!(of(Kind::Dashboard, plain).locks, Default::default());
    assert_eq!(of(Kind::Question, question).title, "q");
    assert!(trash::list(&pool, &[], 10).await.unwrap().is_empty());
    assert_eq!(
        trash::list(&pool, &[place.folder], 2).await.unwrap().len(),
        2
    );
}
