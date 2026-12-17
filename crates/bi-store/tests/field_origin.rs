mod common;

use bi_store::StoreError;
use bi_store::repos::permissions;
use bi_store::repos::projects::{self, origin};
use common::TestResult;
use sqlx::{Executor, SqlitePool};

async fn setup(pool: &SqlitePool) -> TestResult<()> {
    projects::create(pool, &common::project_input("sales")).await?;
    pool.execute(
        "INSERT INTO field_sources VALUES(1,7,0);
         INSERT INTO roles(id,name) VALUES(10,'Writer');
         INSERT INTO role_projects(role_id,project_id) VALUES(10,1);
         INSERT INTO role_field_scopes VALUES(10,1,'all',NULL);
         INSERT INTO users(id,email) VALUES(1,'a@example.test');
         INSERT INTO user_roles VALUES(1,10);
         UPDATE roles SET assistant_policy='{\"project_id\":1}' WHERE id=10;
         INSERT INTO sessions(id,user_id,expires_at,assistant_hash,assistant_scope,assistant_review,assistant_until)
         VALUES('link',1,'2099-01-01','sample','{}','review',4000000000);
         UPDATE field_state SET lock_revision=3;",
    ).await?;
    let mut tx = pool.begin().await?;
    origin::record_origin_in(&mut tx, 1, 7, &[1; 28]).await?;
    tx.commit().await?;
    Ok(())
}

async fn state(pool: &SqlitePool) -> TestResult<(i64, i64, bool, bool, bool)> {
    Ok(sqlx::query_as(
        "SELECT revision,source_revision,suspended,
         EXISTS(SELECT 1 FROM field_origins WHERE project_id=1 AND tag=?),
         assistant_policy IS NOT NULL OR assistant_hash IS NOT NULL OR
         assistant_scope IS NOT NULL OR assistant_review IS NOT NULL
         FROM field_state CROSS JOIN field_sources CROSS JOIN roles CROSS JOIN sessions
         WHERE project_id=1 AND roles.id=10 AND sessions.id='link'",
    )
    .bind(&[1u8; 28][..])
    .fetch_one(pool)
    .await?)
}

#[tokio::test]
async fn manual_lock_checks_both_versions_and_revokes_all_access() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    setup(&pool).await?;
    let before = state(&pool).await?;
    let write = before.0 + 3;
    assert_eq!(permissions::for_user(&pool, 1).await?.databases.len(), 1);
    for (w, s) in [(before.0, 7), (write, 6)] {
        assert!(matches!(
            origin::suspend(&pool, 1, w, s).await,
            Err(StoreError::Conflict)
        ));
        assert_eq!(state(&pool).await?, before);
    }
    origin::suspend(&pool, 1, write, 7).await?;
    assert!(matches!(
        origin::suspend(&pool, 1, write, 7).await,
        Err(StoreError::Conflict)
    ));
    assert_eq!(state(&pool).await?, (before.0 + 1, 8, true, false, false));
    assert!(permissions::for_user(&pool, 1).await?.databases.is_empty());
    let origins: i64 = sqlx::query_scalar("SELECT count(*) FROM field_origins")
        .fetch_one(&pool)
        .await?;
    assert_eq!(origins, 0);
    let scopes: i64 = sqlx::query_scalar("SELECT count(*) FROM role_field_scopes")
        .fetch_one(&pool)
        .await?;
    assert_eq!(scopes, 1);
    Ok(())
}

#[tokio::test]
async fn connection_and_activity_change_advance_once_even_when_suspended() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    setup(&pool).await?;
    let before = state(&pool).await?;
    let mut input = common::project_input("sales");
    input.name = "Display".into();
    projects::update(&pool, 1, &input).await?;
    assert_eq!(state(&pool).await?, (before.0, 7, false, true, false));
    for n in 1..=2 {
        input.db_name = format!("other{n}");
        input.is_active = !input.is_active;
        projects::update(&pool, 1, &input).await?;
        assert_eq!(
            state(&pool).await?,
            (before.0 + n, 7 + n, true, false, false)
        );
    }
    Ok(())
}

#[tokio::test]
async fn failed_rotation_preserves_proof_policy_session_and_access() -> TestResult<()> {
    for trigger in [
        "CREATE TRIGGER skip BEFORE UPDATE ON field_sources BEGIN SELECT RAISE(IGNORE); END",
        "CREATE TRIGGER skip BEFORE DELETE ON field_origins BEGIN SELECT RAISE(IGNORE); END",
        "CREATE TRIGGER skip BEFORE UPDATE ON sessions BEGIN SELECT RAISE(IGNORE); END",
        "CREATE TRIGGER skip BEFORE UPDATE ON field_state BEGIN SELECT RAISE(IGNORE); END",
    ] {
        let (_dir, pool) = common::fresh_db().await?;
        setup(&pool).await?;
        let before = state(&pool).await?;
        pool.execute(trigger).await?;
        assert!(origin::suspend(&pool, 1, before.0 + 3, 7).await.is_err());
        assert_eq!(state(&pool).await?, before);
        let mut input = common::project_input("sales");
        input.db_name = "changed".into();
        assert!(projects::update(&pool, 1, &input).await.is_err());
        assert_eq!(projects::get(&pool, 1).await?.db_name, "sales");
        assert_eq!(state(&pool).await?, before);
    }
    Ok(())
}

#[tokio::test]
async fn proof_requires_current_protected_environment_source() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    setup(&pool).await?;
    projects::create(&pool, &common::project_input("legacy")).await?;
    pool.execute(
        "INSERT INTO projects(id,name,slug,db_name,db_host,db_port,db_user)
                  VALUES(3,'Local','local','local','host',3306,'reader');
                  INSERT INTO field_sources VALUES(3,7,0)",
    )
    .await?;
    let mut tx = pool.begin().await?;
    for (id, rev) in [(1, 6), (2, 7), (3, 7)] {
        assert!(matches!(
            origin::record_origin_in(&mut tx, id, rev, &[2; 28]).await,
            Err(StoreError::Conflict)
        ));
    }
    assert!(
        sqlx::query("UPDATE field_origins SET tag=zeroblob(27)")
            .execute(&mut *tx)
            .await
            .is_err()
    );
    origin::record_origin_in(&mut tx, 1, 7, &[3; 28]).await?;
    origin::suspend_in(&mut tx, 1, 7).await?;
    assert!(
        origin::record_origin_in(&mut tx, 1, 7, &[4; 28])
            .await
            .is_err()
    );
    tx.rollback().await?;
    assert!(state(&pool).await?.3);
    Ok(())
}

#[tokio::test]
async fn exhausted_revisions_leave_the_source_unchanged() -> TestResult<()> {
    for change in [
        "UPDATE field_sources SET source_revision=9223372036854775807",
        "UPDATE field_state SET revision=9223372036854775804",
    ] {
        let (_dir, pool) = common::fresh_db().await?;
        setup(&pool).await?;
        pool.execute(change).await?;
        let before = state(&pool).await?;
        assert!(
            origin::suspend(&pool, 1, before.0 + 3, before.1)
                .await
                .is_err()
        );
        assert_eq!(state(&pool).await?, before);
    }
    Ok(())
}
