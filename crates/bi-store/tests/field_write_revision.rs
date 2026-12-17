mod common;

use bi_store::StoreError;
use bi_store::repos::permissions::require_revision;
use bi_store::repos::trash::access_revision;
use common::TestResult;
use sqlx::Executor;

#[tokio::test]
async fn unchanged_revision_allows_the_write_without_advancing_it() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let expected = access_revision(&pool).await?;
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    require_revision(&mut tx, expected).await?;
    tx.execute("INSERT INTO folders(name) VALUES ('Allowed')")
        .await?;
    require_revision(&mut tx, expected).await?;
    tx.commit().await?;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM folders WHERE name = 'Allowed'")
        .fetch_one(&pool)
        .await?;
    assert_eq!(count, 1);
    Ok(())
}

#[tokio::test]
async fn revoked_grant_invalidates_the_write_even_after_restoration() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(
        "INSERT INTO projects(id,name,slug,db_name,env_url_key) VALUES (1,'A','a','a','A_URL');
        INSERT INTO roles(id,name) VALUES (100,'Editors');
        INSERT INTO role_projects(role_id,project_id) VALUES (100,1);
        INSERT INTO field_sources VALUES (1,1,0);
        INSERT INTO role_field_scopes VALUES (100,1,'all',NULL);",
    )
    .await?;
    let expected = access_revision(&pool).await?;
    for change in [
        "DELETE FROM role_field_scopes WHERE role_id = 100 AND project_id = 1",
        "INSERT INTO role_field_scopes VALUES (100,1,'all',NULL)",
    ] {
        pool.execute(change).await?;
        let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
        assert!(matches!(
            require_revision(&mut tx, expected).await,
            Err(StoreError::Conflict)
        ));
        tx.rollback().await?;
    }
    Ok(())
}

#[tokio::test]
async fn schedule_lock_invalidates_only_the_pending_write() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(
        "INSERT INTO users(id,email) VALUES(1,'editor@example.test');
         INSERT INTO sessions(id,user_id,expires_at) VALUES('editor',1,'2099-01-01');
         INSERT INTO folders(id,name) VALUES(1,'Reports');
         INSERT INTO dashboards_all(id,folder_id,title) VALUES(1,1,'Original');",
    )
    .await?;
    let pending = access_revision(&pool).await?;
    let delivery = "SELECT revision FROM field_state WHERE id = 1";
    let before: i64 = sqlx::query_scalar(delivery).fetch_one(&pool).await?;

    pool.execute(
        "INSERT INTO report_schedules(dashboard_id,name,cadence,hour,created_by)
         VALUES(1,'Daily','daily',1,1)",
    )
    .await?;
    let after: i64 = sqlx::query_scalar(delivery).fetch_one(&pool).await?;
    assert_eq!(after, before);
    let fresh = access_revision(&pool).await?;
    assert!(fresh > pending);
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    assert!(matches!(
        require_revision(&mut tx, pending).await,
        Err(StoreError::Conflict)
    ));
    require_revision(&mut tx, fresh).await?;
    tx.rollback().await?;
    Ok(())
}
