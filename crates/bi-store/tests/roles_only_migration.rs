//! `015_roles_only.sql` on a database the earlier schema wrote, upgraded
//! through `db::open` as the server does: each person ends on one role, and
//! the grants made to a person alone are gone.

mod common;

use std::path::Path;

use bi_store::models::{DatabaseGrant, Role};
use bi_store::repos::{permissions, users};
use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection};

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

const BEFORE: i64 = 14;

/// An admin, a viewer with a role, two viewers without one (the second with
/// grants of their own), and a disabled one who holds the role.
const ROWS: &str = "
INSERT INTO projects (name, slug, env_url_key, db_name) VALUES ('a', 'a', 'A_URL', 'a');
INSERT INTO folders (id, parent_id, name) VALUES (1, NULL, 'one'), (2, NULL, 'two');
INSERT INTO roles (id, name) VALUES (1, 'Analyst');
INSERT INTO role_folders (role_id, folder_id, can_build) VALUES (1, 1, 1);
INSERT INTO role_projects (role_id, project_id) VALUES (1, 1);
INSERT INTO users (id, email, name, role, role_id, is_active) VALUES
    (1, 'admin@x.com', '', 'admin', NULL, 1),
    (2, 'role@x.com', '', 'viewer', 1, 1),
    (3, 'none@x.com', '', 'viewer', NULL, 1),
    (4, 'own@x.com', '', 'viewer', NULL, 1),
    (5, 'off@x.com', '', 'viewer', 1, 0);
INSERT INTO folder_permissions (user_id, folder_id) VALUES (1, 2), (2, 2), (4, 2);
INSERT INTO project_permissions (user_id, project_id) VALUES (4, 1);
";

async fn write_old(path: &Path) -> common::TestResult<()> {
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .connect()
        .await?;
    MIGRATOR.run_to(BEFORE, &mut conn).await?;
    sqlx::raw_sql(ROWS).execute(&mut conn).await?;
    conn.close().await?;
    Ok(())
}

#[tokio::test]
async fn each_person_ends_on_one_role_and_the_database_opens() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("app.db");
    write_old(&path).await.unwrap();
    let pool = bi_store::db::open(&path).await.unwrap();

    let people: Vec<(i64, Role, String, bool)> = users::list(&pool)
        .await
        .unwrap()
        .into_iter()
        .map(|u| (u.id, u.role, u.role_name, u.is_active))
        .collect();
    let held = |id, role, name: &str, active| (id, role, name.to_owned(), active);
    // By email.
    assert_eq!(
        people,
        [
            held(1, Role::Admin, "مدير", true),
            held(3, Role::Viewer, "مشاهد", true),
            held(5, Role::Viewer, "Analyst", false),
            held(4, Role::Viewer, "مشاهد", true),
            held(2, Role::Viewer, "Analyst", true),
        ]
    );
    let assigned: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM user_roles")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(assigned, 5);

    // A written role gives what it gave; a grant of one's own gives nothing.
    let by_role = permissions::for_user(&pool, 2).await.unwrap();
    assert_eq!((by_role.folders, by_role.build_folders), (vec![1], vec![1]));
    let own = permissions::for_user(&pool, 4).await.unwrap();
    assert!(own.folders.is_empty() && own.databases.is_empty());

    let broken = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert!(broken.is_empty());
}

async fn named_roles(path: &Path, names: &[&str]) -> common::TestResult<()> {
    write_old(path).await?;
    let mut conn = SqliteConnectOptions::new().filename(path).connect().await?;
    for name in names {
        sqlx::query("INSERT INTO roles (name) VALUES (?)")
            .bind(name)
            .execute(&mut conn)
            .await?;
    }
    sqlx::raw_sql(
        "UPDATE users SET role_id = 2 WHERE id = 2;
         INSERT INTO role_folders (role_id, folder_id, can_build) VALUES (2, 1, 1);
         INSERT INTO role_projects (role_id, project_id) VALUES (2, 1);",
    )
    .execute(&mut conn)
    .await?;
    conn.close().await?;
    Ok(())
}

#[tokio::test]
async fn a_legacy_role_keeps_its_users_and_grants_when_its_name_is_reserved() {
    for name in ["مدير", "مشاهد"] {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("app.db");
        named_roles(&path, &[name]).await.unwrap();
        let pool = bi_store::db::open(&path).await.unwrap();
        let people = users::list(&pool).await.unwrap();
        let user = |id| people.iter().find(|u| u.id == id).unwrap();
        assert_eq!(user(1).role, Role::Admin);
        assert_eq!(user(1).role_name, "مدير");
        assert_eq!(user(2).role, Role::Viewer);
        assert_eq!(user(2).role_name, format!("{name} (2)"));
        assert_eq!(user(3).role_name, "مشاهد");
        let grants = permissions::for_user(&pool, 2).await.unwrap();
        assert_eq!(grants.build_folders, [1]);
        assert_eq!(
            grants.databases,
            [DatabaseGrant {
                builder_only: false,
                project_id: 1,
                is_active: true
            }]
        );
        let empty = permissions::for_user(&pool, 3).await.unwrap();
        assert!(empty.folders.is_empty() && empty.databases.is_empty());
        pool.close().await;
    }
}

#[tokio::test]
async fn upgrading_a_backup_skips_taken_suffixes_and_reopening_changes_nothing() {
    let dir = tempfile::tempdir().unwrap();
    let original = dir.path().join("old.db");
    named_roles(&original, &["مدير", "مشاهد", "مدير (2)", "مشاهد (3)"])
        .await
        .unwrap();
    let copy = dir.path().join("copy.db");
    bi_store::db::backup(&original, copy.to_str().unwrap())
        .await
        .unwrap();
    for _ in 0..2 {
        let pool = bi_store::db::open(&copy).await.unwrap();
        let names: Vec<String> = sqlx::query_scalar("SELECT name FROM roles ORDER BY id")
            .fetch_all(&pool)
            .await
            .unwrap();
        assert_eq!(
            names,
            [
                "Analyst",
                "مدير (3)",
                "مشاهد (2)",
                "مدير (2)",
                "مشاهد (3)",
                "مدير",
                "مشاهد"
            ]
        );
        let broken: i64 = sqlx::query_scalar("SELECT count(*) FROM pragma_foreign_key_check")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(broken, 0);
        pool.close().await;
    }
}

#[tokio::test]
async fn a_failed_upgrade_leaves_the_original_role_name_intact() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("old.db");
    named_roles(&path, &["مدير"]).await.unwrap();
    let options = SqliteConnectOptions::new().filename(&path);
    let mut conn = options.connect().await.unwrap();
    // A dangling grant makes the final foreign-key check reject the migration.
    sqlx::raw_sql(
        "PRAGMA foreign_keys = OFF;
         INSERT INTO role_projects (role_id, project_id) VALUES (2, 999);",
    )
    .execute(&mut conn)
    .await
    .unwrap();
    conn.close().await.unwrap();
    assert!(bi_store::db::open(&path).await.is_err());
    let mut conn = options.connect().await.unwrap();
    let name: String = sqlx::query_scalar("SELECT name FROM roles WHERE id = 2")
        .fetch_one(&mut conn)
        .await
        .unwrap();
    assert_eq!(name, "مدير");
    sqlx::query("DELETE FROM role_projects WHERE project_id = 999")
        .execute(&mut conn)
        .await
        .unwrap();
    conn.close().await.unwrap();
    bi_store::db::open(&path).await.unwrap().close().await;
}
