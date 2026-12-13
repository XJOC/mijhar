//! Tab writes have to use the order left by the preceding writer.

mod common;

use std::time::Duration;

use bi_store::repos::tabs;
use sqlx::{Sqlite, SqlitePool, Transaction};
use tokio::time::timeout;

async fn pending_third_tab(
    pool: &SqlitePool,
) -> common::TestResult<(i64, i64, Transaction<'static, Sqlite>)> {
    let folder = common::folder(pool, "Sales").await?;
    let board = common::dashboard(pool, folder.id).await?;
    let second = tabs::add(pool, board, "B", Some("A")).await?;
    let mut writer = pool.begin().await?;
    sqlx::query("INSERT INTO dashboard_tabs (dashboard_id, name, position) VALUES (?, 'C', 2)")
        .bind(board)
        .execute(&mut *writer)
        .await?;
    Ok((board, second.id, writer))
}

#[tokio::test]
async fn an_append_waits_and_takes_the_position_after_the_pending_tab() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, _, writer) = pending_third_tab(&pool).await.unwrap();

    let adding = tabs::add(&pool, board, "D", None);
    tokio::pin!(adding);
    timeout(Duration::from_millis(200), &mut adding)
        .await
        .expect_err("the operation completed while the previous writer held the lock");
    writer.commit().await.unwrap();

    let added = adding.await.unwrap();
    assert_eq!(added.position, 3);
    assert_eq!(tabs::list(&pool, board).await.unwrap().len(), 4);
}

#[tokio::test]
async fn a_delete_waits_and_keeps_two_tabs_instead_of_removing_both() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, second, writer) = pending_third_tab(&pool).await.unwrap();

    let deleting = tabs::delete(&pool, second, None);
    tokio::pin!(deleting);
    timeout(Duration::from_millis(200), &mut deleting)
        .await
        .expect_err("the operation completed while the previous writer held the lock");
    writer.commit().await.unwrap();

    assert_eq!(deleting.await.unwrap(), board);
    let left = tabs::list(&pool, board).await.unwrap();
    assert_eq!(left.len(), 2);
    assert_eq!((left[0].name.as_str(), left[0].position), ("A", 0));
    assert_eq!((left[1].name.as_str(), left[1].position), ("C", 1));
}
