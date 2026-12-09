mod common;

use std::time::Duration;

use bi_store::repos::recent_views::{self, Kind, MAX_PER_USER};
use sqlx::SqlitePool;

async fn user(pool: &SqlitePool, email: &str) -> common::TestResult<i64> {
    Ok(common::viewer(pool, email).await?.id)
}

/// Timestamps have milliseconds, so a pause of a few of them orders two
/// writes that follow each other.
async fn tick() {
    tokio::time::sleep(Duration::from_millis(5)).await;
}

async fn targets(pool: &SqlitePool, user_id: i64) -> common::TestResult<Vec<(Kind, String)>> {
    let views = recent_views::list(pool, user_id).await?;
    Ok(views
        .into_iter()
        .map(|view| (view.kind, view.target))
        .collect())
}

#[tokio::test]
async fn the_latest_is_first_and_a_repeat_moves_to_the_front_without_a_second_row() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let me = user(&pool, "me@x.com").await.unwrap();
    for (kind, target) in [
        (Kind::Dashboard, "1"),
        (Kind::Table, "6/orders"),
        (Kind::Dashboard, "2"),
        (Kind::Dashboard, "1"),
    ] {
        recent_views::record(&pool, me, kind, target).await.unwrap();
        tick().await;
    }
    assert_eq!(
        targets(&pool, me).await.unwrap(),
        [
            (Kind::Dashboard, "1".to_owned()),
            (Kind::Dashboard, "2".to_owned()),
            (Kind::Table, "6/orders".to_owned()),
        ]
    );
}

#[tokio::test]
async fn only_the_latest_eight_stay_for_each_user() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let me = user(&pool, "me@x.com").await.unwrap();
    let other = user(&pool, "other@x.com").await.unwrap();
    recent_views::record(&pool, other, Kind::Dashboard, "1")
        .await
        .unwrap();
    for n in 0..12 {
        recent_views::record(&pool, me, Kind::Dashboard, &n.to_string())
            .await
            .unwrap();
        tick().await;
    }
    let mine = targets(&pool, me).await.unwrap();
    assert_eq!(mine.len(), MAX_PER_USER as usize);
    let expected: Vec<_> = (4..12)
        .rev()
        .map(|n| (Kind::Dashboard, n.to_string()))
        .collect();
    assert_eq!(mine, expected);
    assert_eq!(targets(&pool, other).await.unwrap().len(), 1);

    let stored: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM recent_views WHERE user_id = ?")
        .bind(me)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(stored, MAX_PER_USER);
}

#[tokio::test]
async fn a_target_past_its_length_is_an_error_and_writes_nothing() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let me = user(&pool, "me@x.com").await.unwrap();
    let long = "x".repeat(201);
    assert!(
        recent_views::record(&pool, me, Kind::Table, &long)
            .await
            .is_err()
    );
    assert!(targets(&pool, me).await.unwrap().is_empty());
}
