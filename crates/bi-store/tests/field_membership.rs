mod common;

use bi_store::repos::{sessions, users};
use sqlx::SqlitePool;

async fn revision(pool: &SqlitePool) -> common::TestResult<i64> {
    Ok(
        sqlx::query_scalar("SELECT revision FROM field_state WHERE id = 1")
            .fetch_one(pool)
            .await?,
    )
}

async fn open_session(pool: &SqlitePool, id: i64) -> common::TestResult<()> {
    let expiry = sqlx::types::chrono::Utc::now().naive_utc() + std::time::Duration::from_secs(3600);
    sessions::create(pool, "s", id, expiry).await?;
    Ok(())
}

#[tokio::test]
async fn role_round_trip_invalidates_both_reviews() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let user = common::viewer(&pool, "viewer@example.test").await?;
    let admin = common::role_id(&pool, "مدير").await?;
    let before = revision(&pool).await?;
    open_session(&pool, user.id).await?;
    sqlx::query(
        "UPDATE sessions SET assistant_hash = 'bound', assistant_review = 'pending' WHERE id = 's'",
    )
    .execute(&pool)
    .await?;
    users::update(&pool, user.id, admin, true).await?;
    assert_eq!(revision(&pool).await?, before + 1);
    users::update(&pool, user.id, user.role_id, true).await?;
    assert_eq!(revision(&pool).await?, before + 2);
    let revoked: bool = sqlx::query_scalar(
        "SELECT assistant_hash IS NULL AND assistant_review IS NULL FROM sessions WHERE id = 's'",
    )
    .fetch_one(&pool)
    .await?;
    assert!(revoked);
    Ok(())
}

#[tokio::test]
async fn each_new_account_advances_once() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let start = revision(&pool).await?;
    assert!(
        users::create_first_admin(&pool, "first@example.test", "", "hash")
            .await?
            .is_some()
    );
    assert_eq!(revision(&pool).await?, start + 1);
    assert!(
        users::create_first_admin(&pool, "other@example.test", "", "hash")
            .await?
            .is_none()
    );
    assert_eq!(revision(&pool).await?, start + 1);
    users::create_admin(&pool, "recovery@example.test", "").await?;
    assert_eq!(revision(&pool).await?, start + 2);
    common::viewer(&pool, "viewer@example.test").await?;
    assert_eq!(revision(&pool).await?, start + 3);
    assert!(
        users::create_from_sign_in(&pool, "new@example.test", "", "issuer", "sub")
            .await?
            .is_some()
    );
    assert_eq!(revision(&pool).await?, start + 4);
    Ok(())
}

#[tokio::test]
async fn only_access_changes_advance_the_revision() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let user = users::create_admin(&pool, "admin@example.test", "").await?;
    let before = revision(&pool).await?;
    users::update_name(&pool, user.id, "New name").await?;
    users::update(&pool, user.id, user.role_id, true).await?;
    assert_eq!(revision(&pool).await?, before);
    users::update(&pool, user.id, user.role_id, false).await?;
    assert_eq!(revision(&pool).await?, before + 1);
    users::update(&pool, user.id, user.role_id, false).await?;
    assert_eq!(revision(&pool).await?, before + 1);
    users::update(&pool, user.id, user.role_id, true).await?;
    assert_eq!(revision(&pool).await?, before + 2);
    Ok(())
}

#[tokio::test]
async fn failed_revision_rolls_back_membership_and_sessions() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let user = common::viewer(&pool, "viewer@example.test").await?;
    let admin = common::role_id(&pool, "مدير").await?;
    let before = revision(&pool).await?;
    open_session(&pool, user.id).await?;
    sqlx::query("CREATE TRIGGER reject_revision BEFORE UPDATE ON field_state BEGIN SELECT RAISE(ABORT, 'blocked'); END")
        .execute(&pool).await?;
    assert!(users::update(&pool, user.id, admin, false).await.is_err());
    let current = users::get(&pool, user.id).await?;
    assert!(current.is_active);
    assert_eq!(current.role_id, user.role_id);
    assert!(sessions::find_active(&pool, "s").await?.is_some());
    assert!(
        users::create_admin(&pool, "failed@example.test", "")
            .await
            .is_err()
    );
    assert!(
        users::find_by_email(&pool, "failed@example.test")
            .await?
            .is_none()
    );
    assert_eq!(revision(&pool).await?, before);
    Ok(())
}
