mod common;

use bi_store::models::DatabaseGrant;
use bi_store::models::FieldSourceState::{Blocked, Ready};
use bi_store::repos::permissions::{for_user, for_user_in};
use common::TestResult;
use sqlx::Executor;

const SETUP: &str = "
INSERT INTO projects (id, name, slug, env_url_key, db_name, is_active) VALUES
    (1, 'Sales', 'sales', 'SALES_URL', 'sales', 1),
    (2, 'Old', 'old', 'OLD_URL', 'old', 0);
INSERT INTO roles (id, name) VALUES (10, 'Readers'), (11, 'Authors');
INSERT INTO users (id, email) VALUES (1, 'a@example.test');
INSERT INTO user_roles (user_id, role_id) VALUES (1, 10);
INSERT INTO folders (id, name) VALUES (1, 'Reports');
INSERT INTO role_folders (role_id, folder_id, can_build) VALUES (10, 1, 0);
INSERT INTO role_projects (role_id, project_id, builder_only) VALUES
    (10, 1, 1), (11, 1, 0), (10, 2, 1);
INSERT INTO field_sources (project_id, source_revision) VALUES (1, 1);
INSERT INTO role_field_scopes VALUES (11, 1, 'all', NULL);
";

fn legacy() -> DatabaseGrant {
    DatabaseGrant {
        project_id: 2,
        builder_only: true,
        is_active: false,
    }
}

#[tokio::test]
async fn selected_keeps_folder_and_legacy_only() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute(
        r#"INSERT INTO role_field_scopes VALUES
        (10, 1, 'selected', '[{"name":"orders","columns":["total"]}]')"#,
    )
    .await?;
    let grants = for_user(&pool, 1).await?;
    assert_eq!(grants.field_sources.get(&1), Some(&Ready));
    let debug = format!("{grants:?}");
    for secret in ["orders", "total", "selected", "columns"] {
        assert!(!debug.contains(secret));
    }
    assert_eq!(grants.folders, [1]);
    assert!(grants.build_folders.is_empty());
    assert_eq!(grants.databases, [legacy()]);
    Ok(())
}

#[tokio::test]
async fn missing_scope_cannot_borrow_another_roles_all_even_in_a_transaction() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    let before = for_user(&pool, 1).await?;
    assert_eq!(before.databases, [legacy()]);

    let mut tx = pool.begin().await?;
    tx.execute("UPDATE user_roles SET role_id = 11 WHERE user_id = 1")
        .await?;
    let switched = for_user_in(&mut tx, 1).await?;
    assert!(switched.folders.is_empty());
    assert_eq!(
        switched.databases,
        [DatabaseGrant {
            project_id: 1,
            builder_only: false,
            is_active: true
        }]
    );
    tx.rollback().await?;
    assert_eq!(for_user(&pool, 1).await?, before);
    Ok(())
}

#[tokio::test]
async fn all_respects_builder_level_suspension_and_last_revocation() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute("INSERT INTO role_field_scopes VALUES (10, 1, 'all', NULL)")
        .await?;
    let both = for_user(&pool, 1).await?;
    assert_eq!(
        both.databases,
        [
            DatabaseGrant {
                project_id: 1,
                builder_only: true,
                is_active: true
            },
            legacy()
        ]
    );

    pool.execute("UPDATE field_sources SET suspended = 1")
        .await?;
    assert_eq!(for_user(&pool, 1).await?.databases, [legacy()]);
    pool.execute("UPDATE field_sources SET suspended = 0")
        .await?;
    assert_eq!(for_user(&pool, 1).await?, both);

    pool.execute("DELETE FROM role_projects WHERE project_id = 1 AND role_id = 10")
        .await?;
    assert_eq!(for_user(&pool, 1).await?.databases, [legacy()]);
    pool.execute("DELETE FROM role_projects WHERE project_id = 1")
        .await?;
    pool.execute("DELETE FROM role_projects WHERE role_id = 10")
        .await?;
    let viewer = for_user(&pool, 1).await?;
    assert_eq!(viewer.folders, [1]);
    assert!(viewer.databases.is_empty());
    assert_eq!(viewer.field_sources.get(&1), Some(&Ready));
    pool.execute("INSERT INTO role_projects (role_id, project_id) VALUES (10, 1)")
        .await?;
    assert_eq!(for_user(&pool, 1).await?, viewer);
    Ok(())
}

#[tokio::test]
async fn inconsistent_all_and_unknown_mode_are_denied() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    let mut tx = pool.begin().await?;
    // Simulate damaged rows that normal writes cannot produce.
    tx.execute(
        "PRAGMA ignore_check_constraints = ON;
        INSERT INTO role_field_scopes VALUES (10, 1, 'all', '[]');
        PRAGMA ignore_check_constraints = OFF;",
    )
    .await?;
    assert_eq!(for_user_in(&mut tx, 1).await?.databases, [legacy()]);
    tx.execute(
        "PRAGMA ignore_check_constraints = ON;
        UPDATE role_field_scopes SET mode = 'unknown', selection_json = NULL WHERE role_id = 10;
        PRAGMA ignore_check_constraints = OFF;",
    )
    .await?;
    assert_eq!(for_user_in(&mut tx, 1).await?.databases, [legacy()]);
    tx.rollback().await?;
    Ok(())
}

#[tokio::test]
async fn protection_without_a_grant_tracks_the_transaction() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute("DELETE FROM user_roles").await?;
    let ready = for_user(&pool, 1).await?;
    assert!(ready.databases.is_empty());
    let mut tx = pool.begin().await?;
    tx.execute("UPDATE field_sources SET suspended = 1").await?;
    let blocked = for_user_in(&mut tx, 1).await?;
    assert_ne!(blocked, ready);
    assert_eq!(ready.field_sources.get(&1), Some(&Ready));
    assert_eq!(blocked.field_sources.get(&1), Some(&Blocked));
    assert!(!blocked.field_sources.contains_key(&2));
    assert!(blocked.databases.is_empty());
    tx.rollback().await?;
    assert_eq!(for_user(&pool, 1).await?, ready);
    Ok(())
}

#[tokio::test]
async fn invalid_revision_blocks_even_a_full_grant() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    let mut tx = pool.begin().await?;
    tx.execute("UPDATE user_roles SET role_id = 11").await?;
    let ready = for_user_in(&mut tx, 1).await?;
    assert_eq!(ready.databases[0].project_id, 1);
    tx.execute(
        "PRAGMA ignore_check_constraints = ON;
         UPDATE field_sources SET source_revision = 0;
         PRAGMA ignore_check_constraints = OFF;",
    )
    .await?;
    let damaged = for_user_in(&mut tx, 1).await?;
    assert_eq!(damaged.field_sources.get(&1), Some(&Blocked));
    assert!(damaged.databases.is_empty());
    tx.execute("UPDATE field_sources SET source_revision = 2")
        .await?;
    assert_eq!(for_user_in(&mut tx, 1).await?, ready);
    tx.rollback().await?;
    Ok(())
}
