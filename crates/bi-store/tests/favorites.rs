mod common;

use bi_store::repos::favorites::{self, FavoriteError, MAX_PER_USER};
use bi_store::{StoreError, repos::dashboards};
use sqlx::SqlitePool;

/// Two users and `count` dashboards in one folder. Returns the user ids and
/// the dashboard ids.
async fn seed(pool: &SqlitePool, count: usize) -> common::TestResult<([i64; 2], Vec<i64>)> {
    let one = common::viewer(pool, "one@x.com").await?.id;
    let two = common::viewer(pool, "two@x.com").await?.id;
    let project = common::project(pool, "alpha").await?;
    let folder = common::folder(pool, project.id, "F").await?.id;
    let mut ids = Vec::new();
    for n in 0..count {
        let input = dashboards::DashboardInput {
            title: format!("D{n}"),
            description: String::new(),
            filters: Vec::new(),
        };
        ids.push(dashboards::create(pool, folder, &input).await?.id);
    }
    Ok(([one, two], ids))
}

#[tokio::test]
async fn adding_twice_is_one_favorite_and_removing_a_stranger_is_fine() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let ([one, two], ids) = seed(&pool, 2).await.unwrap();

    favorites::add(&pool, one, ids[0]).await.unwrap();
    favorites::add(&pool, one, ids[0]).await.unwrap();
    favorites::add(&pool, two, ids[1]).await.unwrap();
    assert_eq!(favorites::ids(&pool, one).await.unwrap(), [ids[0]].into());
    assert_eq!(favorites::ids(&pool, two).await.unwrap(), [ids[1]].into());

    favorites::remove(&pool, one, ids[1]).await.unwrap();
    favorites::remove(&pool, one, ids[0]).await.unwrap();
    favorites::remove(&pool, one, ids[0]).await.unwrap();
    assert!(favorites::ids(&pool, one).await.unwrap().is_empty());
    assert_eq!(favorites::ids(&pool, two).await.unwrap().len(), 1);
}

#[tokio::test]
async fn the_fifty_first_is_refused_but_a_repeat_at_the_limit_is_not() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let ([one, two], ids) = seed(&pool, MAX_PER_USER as usize + 1).await.unwrap();
    for id in &ids[..MAX_PER_USER as usize] {
        favorites::add(&pool, one, *id).await.unwrap();
    }

    let full = favorites::add(&pool, one, ids[50]).await;
    assert!(matches!(full, Err(FavoriteError::Full)));
    favorites::add(&pool, one, ids[0]).await.unwrap();
    assert_eq!(
        favorites::ids(&pool, one).await.unwrap().len(),
        MAX_PER_USER as usize
    );

    // The limit is per user, and a removal makes room.
    favorites::add(&pool, two, ids[50]).await.unwrap();
    favorites::remove(&pool, one, ids[0]).await.unwrap();
    favorites::add(&pool, one, ids[50]).await.unwrap();
}

#[tokio::test]
async fn a_dashboard_that_does_not_exist_is_not_found() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let ([one, _], _) = seed(&pool, 0).await.unwrap();
    let missing = favorites::add(&pool, one, 999).await;
    assert!(matches!(
        missing,
        Err(FavoriteError::Store(StoreError::NotFound))
    ));
}

#[tokio::test]
async fn deleting_a_dashboard_drops_it_from_the_favorites() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let ([one, _], ids) = seed(&pool, 2).await.unwrap();
    favorites::add(&pool, one, ids[0]).await.unwrap();
    favorites::add(&pool, one, ids[1]).await.unwrap();
    dashboards::delete(&pool, ids[0]).await.unwrap();
    assert_eq!(favorites::ids(&pool, one).await.unwrap(), [ids[1]].into());
}
