mod common;
mod trash_common;

use bi_store::StoreError;
use bi_store::repos::trash::{self, Kind};
use bi_store::repos::{dashboards, questions, widgets};
use sqlx::SqlitePool;
use trash_common::{board, place, saved};

async fn stale_revision(pool: &SqlitePool) -> Result<i64, StoreError> {
    let revision = trash::access_revision(pool).await?;
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(pool)
        .await?;
    Ok(revision)
}

#[tokio::test]
async fn stale_moves_leave_both_items_and_the_card_visible() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let (dashboard, widget) = board(&pool, &place).await.unwrap();
    let question = saved(&pool, &place, "q").await.unwrap();
    let stale = stale_revision(&pool).await.unwrap();

    assert!(matches!(
        trash::trash_dashboard_at(&pool, dashboard, stale).await,
        Err(StoreError::Conflict)
    ));
    assert!(matches!(
        trash::trash_question_at(&pool, question, stale).await,
        Err(StoreError::Conflict)
    ));
    dashboards::get(&pool, dashboard).await.unwrap();
    widgets::get(&pool, widget).await.unwrap();
    questions::get(&pool, question).await.unwrap();

    let current = trash::access_revision(&pool).await.unwrap();
    trash::trash_dashboard_at(&pool, dashboard, current)
        .await
        .unwrap();
    let current = trash::access_revision(&pool).await.unwrap();
    trash::trash_question_at(&pool, question, current)
        .await
        .unwrap();
    assert_eq!(
        trash::list(&pool, &[place.folder], 3).await.unwrap().len(),
        2
    );
}

#[tokio::test]
async fn stale_restore_and_purge_leave_both_items_in_the_trash() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let (dashboard, _) = board(&pool, &place).await.unwrap();
    let question = saved(&pool, &place, "q").await.unwrap();
    trash::trash_dashboard(&pool, dashboard).await.unwrap();
    trash::trash_question(&pool, question).await.unwrap();
    let stale = stale_revision(&pool).await.unwrap();

    for (kind, id) in [(Kind::Dashboard, dashboard), (Kind::Question, question)] {
        assert!(matches!(
            trash::restore_at(&pool, kind, id, stale).await,
            Err(StoreError::Conflict)
        ));
        assert!(matches!(
            trash::purge_at(&pool, kind, id, stale).await,
            Err(StoreError::Conflict)
        ));
        assert_eq!(
            trash::folder_of(&pool, kind, id).await.unwrap(),
            place.folder
        );
    }
}
