mod common;

use bi_store::StoreError;
use bi_store::models::Layout;
use bi_store::repos::settings;

#[tokio::test]
async fn the_board_layout_starts_seamed_and_reads_back_what_was_written() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    assert_eq!(settings::board_layout(&pool).await.unwrap(), Layout::Seamed);

    settings::set_board_layout(&pool, Layout::Spaced)
        .await
        .unwrap();
    assert_eq!(settings::board_layout(&pool).await.unwrap(), Layout::Spaced);
    settings::set_board_layout(&pool, Layout::Seamed)
        .await
        .unwrap();
    assert_eq!(settings::board_layout(&pool).await.unwrap(), Layout::Seamed);
    let rows: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM app_settings")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(rows, 1);
}

#[tokio::test]
async fn a_stored_value_the_enum_does_not_know_is_an_error() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    sqlx::query("UPDATE app_settings SET value = 'grid' WHERE key = 'board_layout'")
        .execute(&pool)
        .await
        .unwrap();
    assert!(matches!(
        settings::board_layout(&pool).await,
        Err(StoreError::Database(_))
    ));
}

#[tokio::test]
async fn a_missing_row_reads_as_the_default() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    sqlx::query("DELETE FROM app_settings")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(settings::board_layout(&pool).await.unwrap(), Layout::Seamed);
    settings::set_board_layout(&pool, Layout::Spaced)
        .await
        .unwrap();
    assert_eq!(settings::board_layout(&pool).await.unwrap(), Layout::Spaced);
}
