mod common;
mod role_common;

use bi_store::StoreError;
use bi_store::repos::arrangement::{self, Placement};
use bi_store::repos::tabs::{self, TabError};
use bi_store::repos::{roles, widgets};
use common::TestResult;
use role_common::{build, role, see};
use sqlx::SqlitePool;

async fn revision(pool: &SqlitePool) -> TestResult<i64> {
    Ok(
        sqlx::query_scalar("SELECT revision FROM field_state WHERE id = 1")
            .fetch_one(pool)
            .await?,
    )
}

fn place(id: i64, col: i64) -> Placement {
    Placement {
        id,
        col,
        row: 1,
        width: 2,
        height: 2,
    }
}

#[tokio::test]
async fn losing_and_regaining_build_rights_invalidates_all_four_writes() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let folder = common::folder(&pool, "Boards").await?.id;
    let project = common::project(&pool, "sales").await?.id;
    let board = common::dashboard(&pool, folder).await?;
    let second = tabs::add(&pool, board, "Second", Some("First")).await?;
    let before = tabs::list(&pool, board).await?;
    let first = before[0].id;
    let a = common::card(&pool, board, Some(first), project).await?;
    let b = common::card(&pool, board, Some(first), project).await?;
    common::card(&pool, board, Some(second.id), project).await?;
    let cards = widgets::list(&pool, board).await?;
    let layout = [place(b, 1), place(a, 3)];
    let writer = role("Editors", vec![build(folder)], &[project]);
    let id = roles::create(&pool, &writer).await?.id;
    let stale = revision(&pool).await?;
    roles::update(&pool, id, &role("Editors", vec![see(folder)], &[project])).await?;
    roles::update(&pool, id, &writer).await?;
    let fresh = revision(&pool).await?;
    assert!(fresh > stale);

    assert!(matches!(
        tabs::add_at(&pool, board, "Third", None, stale).await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    assert!(matches!(
        tabs::update_at(&pool, first, "Moved", 1, stale).await,
        Err(StoreError::Conflict)
    ));
    assert!(matches!(
        tabs::delete_at(&pool, first, Some(second.id), stale).await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    assert!(matches!(
        arrangement::save_at(&pool, board, Some(first), &layout, stale).await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    assert_eq!(tabs::list(&pool, board).await?, before);
    assert_eq!(widgets::list(&pool, board).await?, cards);
    assert_eq!(revision(&pool).await?, fresh);
    arrangement::save_at(&pool, board, Some(first), &layout, fresh).await?;
    let after = widgets::list(&pool, board).await?;
    assert_eq!(after.iter().find(|w| w.id == a).unwrap().position, 1);
    assert_eq!(
        after.iter().find(|w| w.tab_id == Some(second.id)),
        cards.iter().find(|w| w.tab_id == Some(second.id))
    );
    Ok(())
}

#[tokio::test]
async fn duplicate_second_name_rolls_back_first_tab_and_card_assignment() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let folder = common::folder(&pool, "Boards").await?.id;
    let project = common::project(&pool, "sales").await?.id;
    let board = common::dashboard(&pool, folder).await?;
    common::card(&pool, board, None, project).await?;
    let before = widgets::list(&pool, board).await?;
    let current = revision(&pool).await?;
    assert!(matches!(
        tabs::add_at(&pool, board, "Same", Some("Same"), current).await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    assert!(tabs::list(&pool, board).await?.is_empty());
    assert_eq!(widgets::list(&pool, board).await?, before);
    assert_eq!(revision(&pool).await?, current);
    let tab = tabs::add_at(&pool, board, "Second", Some("First"), current).await?;
    tabs::update_at(&pool, tab.id, "Renamed", 0, revision(&pool).await?).await?;
    tabs::delete_at(&pool, tab.id, None, revision(&pool).await?).await?;
    assert!(tabs::list(&pool, board).await?.is_empty());
    assert_eq!(widgets::list(&pool, board).await?, before);
    Ok(())
}
