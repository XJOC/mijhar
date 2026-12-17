mod common;

use bi_store::StoreError;
use bi_store::models::SealedPassword;
use bi_store::repos::permissions::{for_user, require_revision};
use bi_store::repos::projects::{self, ConnectionInput};
use common::TestResult;
use sqlx::{Executor, SqlitePool};

async fn state(pool: &SqlitePool) -> TestResult<(bool, i64, i64)> {
    Ok(sqlx::query_as(
        "SELECT suspended, source_revision, revision FROM field_sources \
        CROSS JOIN field_state WHERE project_id = 1",
    )
    .fetch_one(pool)
    .await?)
}

async fn protect(pool: &SqlitePool) -> TestResult<()> {
    pool.execute("INSERT INTO field_sources (project_id, source_revision) VALUES (1, 7)")
        .await?;
    Ok(())
}

#[tokio::test]
async fn key_change_suspends_source() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let mut input = common::project_input("sales");
    projects::create(&pool, &input).await?;
    protect(&pool).await?;
    input.name = "New label".into();
    projects::update(&pool, 1, &input).await?;
    assert_eq!(state(&pool).await?, (false, 7, 0));
    input.connection = ConnectionInput::EnvUrl("OTHER_KEY".into());
    projects::update(&pool, 1, &input).await?;
    assert_eq!(state(&pool).await?, (true, 8, 1));
    Ok(())
}

fn fields(host: &str, port: i64, user: &str, password: Option<u8>) -> ConnectionInput {
    ConnectionInput::Fields {
        host: host.into(),
        port,
        user: user.into(),
        password: password.map(|byte| SealedPassword::new(vec![byte; 32])),
    }
}

#[tokio::test]
async fn connection_fields_and_password_retention() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let mut input = common::project_input("sales");
    input.connection = fields("a", 3306, "reader", Some(1));
    let old = projects::create(&pool, &input).await?;
    protect(&pool).await?;
    input.name = "New label".into();
    input.connection = fields("a", 3306, "reader", None);
    let saved = projects::update(&pool, 1, &input).await?;
    assert_eq!(saved.db_password_enc, old.db_password_enc);
    assert_eq!(state(&pool).await?, (false, 7, 0));
    for (revision, connection) in (1..).zip([
        fields("a", 3306, "reader", Some(2)),
        fields("b", 3306, "reader", None),
        fields("b", 3307, "reader", None),
        fields("b", 3307, "other", None),
        ConnectionInput::EnvUrl("KEY".into()),
        fields("b", 3307, "other", None),
    ]) {
        input.connection = connection;
        projects::update(&pool, 1, &input).await?;
        assert_eq!(state(&pool).await?, (true, 7 + revision, revision));
    }
    Ok(())
}

#[tokio::test]
async fn physical_name_engine_and_activity() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let mut input = common::project_input("sales");
    projects::create(&pool, &input).await?;
    protect(&pool).await?;
    input.is_active = false;
    projects::update(&pool, 1, &input).await?;
    assert_eq!(state(&pool).await?, (false, 7, 1));
    input.db_name = "archive".into();
    projects::update(&pool, 1, &input).await?;
    assert_eq!(state(&pool).await?, (true, 8, 2));
    input.is_active = true;
    projects::update(&pool, 1, &input).await?;
    assert_eq!(state(&pool).await?, (true, 8, 3));
    input.kind = "postgres".into();
    input.is_active = false;
    projects::update(&pool, 1, &input).await?;
    assert_eq!(state(&pool).await?, (true, 9, 4));
    Ok(())
}

const GRANTS: &str = r#"
INSERT INTO roles (id, name) VALUES (10, 'Full'), (11, 'Limited');
INSERT INTO users (id, email) VALUES (1, 'a@example.test'), (2, 'b@example.test');
INSERT INTO user_roles (user_id, role_id) VALUES (1, 10), (2, 11);
INSERT INTO role_projects (role_id, project_id, builder_only) VALUES (10, 1, 0), (11, 1, 1);
INSERT INTO role_field_scopes VALUES (10, 1, 'all', NULL),
    (11, 1, 'selected', '[{"name":"orders","columns":["total"]}]');
"#;

async fn scopes(pool: &SqlitePool) -> TestResult<Vec<(i64, String, Option<String>)>> {
    Ok(sqlx::query_as(
        "SELECT role_id, mode, selection_json FROM role_field_scopes ORDER BY role_id",
    )
    .fetch_all(pool)
    .await?)
}

#[tokio::test]
async fn suspension_preserves_scopes_and_blocks_general_access() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let mut input = common::project_input("sales");
    projects::create(&pool, &input).await?;
    protect(&pool).await?;
    pool.execute(GRANTS).await?;
    let before = scopes(&pool).await?;
    assert_eq!(for_user(&pool, 1).await?.databases.len(), 1);
    assert!(for_user(&pool, 2).await?.databases.is_empty());
    input.db_name = "other".into();
    projects::update(&pool, 1, &input).await?;
    assert_eq!(scopes(&pool).await?, before);
    for id in [1, 2] {
        assert!(for_user(&pool, id).await?.databases.is_empty());
    }
    projects::delete(&pool, 1).await?;
    assert!(scopes(&pool).await?.is_empty());
    let revision: i64 = sqlx::query_scalar("SELECT revision FROM field_state")
        .fetch_one(&pool)
        .await?;
    assert_eq!(revision, 2);
    Ok(())
}

#[tokio::test]
async fn revision_failure_rolls_back_update_and_delete() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let mut input = common::project_input("sales");
    let old = projects::create(&pool, &input).await?;
    protect(&pool).await?;
    pool.execute(GRANTS).await?;
    let before = scopes(&pool).await?;
    pool.execute("CREATE TRIGGER fail_revision BEFORE UPDATE ON field_state BEGIN SELECT RAISE(ABORT, 'blocked'); END").await?;
    input.db_name = "other".into();
    assert!(projects::update(&pool, 1, &input).await.is_err());
    assert_eq!(projects::get(&pool, 1).await?, old);
    assert_eq!(state(&pool).await?, (false, 7, 0));
    assert!(projects::delete(&pool, 1).await.is_err());
    assert_eq!(projects::get(&pool, 1).await?, old);
    assert_eq!(state(&pool).await?, (false, 7, 0));
    assert_eq!(scopes(&pool).await?, before);
    Ok(())
}

#[tokio::test]
async fn legacy_connection_change_does_not_enable_protection() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let mut input = common::project_input("sales");
    projects::create(&pool, &input).await?;
    input.db_name = "other".into();
    projects::update(&pool, 1, &input).await?;
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM field_sources")
        .fetch_one(&pool)
        .await?;
    assert_eq!(count, 0);
    Ok(())
}

async fn revisions(pool: &SqlitePool) -> TestResult<(i64, i64, i64)> {
    Ok(sqlx::query_as(
        "SELECT revision, lock_revision, write_revision FROM field_state WHERE id = 1",
    )
    .fetch_one(pool)
    .await?)
}

#[tokio::test]
async fn legacy_password_and_restored_host_invalidate_only_pending_writes() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let mut input = common::project_input("sales");
    input.connection = fields("a", 3306, "reader", Some(1));
    projects::create(&pool, &input).await?;
    input.name = "Display".into();
    input.connection = fields("a", 3306, "reader", None);
    projects::update(&pool, 1, &input).await?;
    assert_eq!(revisions(&pool).await?, (0, 0, 0));

    for (write, stale, connection) in [
        (1, 0, fields("a", 3306, "reader", Some(2))),
        (2, 1, fields("b", 3306, "reader", None)),
        // The preview from before the round trip must still be stale.
        (3, 1, fields("a", 3306, "reader", None)),
    ] {
        input.connection = connection;
        projects::update(&pool, 1, &input).await?;
        assert_eq!(revisions(&pool).await?, (0, write, write));
        let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
        assert!(matches!(
            require_revision(&mut tx, stale).await,
            Err(StoreError::Conflict)
        ));
        require_revision(&mut tx, write).await?;
        tx.rollback().await?;
    }
    Ok(())
}

#[tokio::test]
async fn simultaneous_activity_and_connection_changes_advance_once() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let mut input = common::project_input("sales");
    projects::create(&pool, &input).await?;
    input.connection = ConnectionInput::EnvUrl("OTHER_KEY".into());
    input.is_active = false;
    projects::update(&pool, 1, &input).await?;
    assert_eq!(revisions(&pool).await?, (1, 0, 1));

    protect(&pool).await?;
    input.db_name = "archive".into();
    input.is_active = true;
    projects::update(&pool, 1, &input).await?;
    assert_eq!(revisions(&pool).await?, (2, 0, 2));
    assert_eq!(state(&pool).await?, (true, 8, 2));
    Ok(())
}

#[tokio::test]
async fn skipped_write_revision_rejects_legacy_rotation() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let mut input = common::project_input("sales");
    projects::create(&pool, &input).await?;
    pool.execute(
        "CREATE TRIGGER skip_lock BEFORE UPDATE OF lock_revision ON field_state
         BEGIN SELECT RAISE(IGNORE); END",
    )
    .await?;
    input.db_name = "archive".into();
    assert!(projects::update(&pool, 1, &input).await.is_err());
    assert_eq!(projects::get(&pool, 1).await?.db_name, "sales");
    assert_eq!(revisions(&pool).await?, (0, 0, 0));
    Ok(())
}
