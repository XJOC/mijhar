//! The written roles (`011_roles.sql`) around the split (`014_split.sql`),
//! which a new database runs after them and an upgraded one may have run
//! before they existed. Either way `015_roles_only.sql` comes last.

mod common;
mod role_common;

use std::path::Path;

use bi_store::models::{DatabaseGrant, Role, UserPermissions};
use bi_store::repos::{permissions, roles, users};
use role_common::{build, role};
use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection, SqlitePool};
use tempfile::TempDir;

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

const ROLES_VERSION: i64 = 11;
/// The first schema that needs the roles to be there.
const ROLES_ONLY: i64 = 15;
const ADMIN: i64 = 1;
const VIEWER: i64 = 2;

/// Folder 2 is under project 1, folder 3 is a project of its own.
const ROWS: &str = "
INSERT INTO projects (name, slug, env_url_key, db_name)
    VALUES ('p', 'p', 'P_URL', 'p'), ('q', 'q', 'Q_URL', 'q');
INSERT INTO folders (id, parent_id, name) VALUES (1, NULL, 'p'), (2, 1, 'f'), (3, NULL, 'g');
INSERT INTO users (email, name, role)
    VALUES ('a@x.com', 'a', 'admin'), ('b@x.com', 'b', 'viewer');
INSERT INTO project_permissions (user_id, project_id) VALUES (1, 1), (2, 1), (2, 2);
INSERT INTO folder_permissions (user_id, folder_id) VALUES (1, 1), (2, 2), (2, 3);
";

/// A database that ran every migration before `ROLES_ONLY` but the roles',
/// and holds `ROWS`.
async fn write_without_roles(path: &Path) -> common::TestResult<()> {
    let others = MIGRATOR
        .iter()
        .filter(|m| m.version != ROLES_VERSION && m.version < ROLES_ONLY)
        .cloned()
        .collect();
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .connect()
        .await?;
    Migrator::with_migrations(others).run(&mut conn).await?;
    let has_roles: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE name = 'roles')")
            .fetch_one(&mut conn)
            .await?;
    assert!(!has_roles);
    sqlx::raw_sql(ROWS).execute(&mut conn).await?;
    conn.close().await?;
    Ok(())
}

/// That database, upgraded by `db::open` as the server does.
async fn upgraded() -> common::TestResult<(TempDir, SqlitePool)> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    write_without_roles(&path).await?;
    let pool = bi_store::db::open(&path).await?;
    Ok((dir, pool))
}

fn granted(folders: &[i64], databases: &[i64]) -> UserPermissions {
    UserPermissions {
        folders: folders.to_vec(),
        field_sources: Default::default(),
        databases: databases
            .iter()
            .map(|&project_id| DatabaseGrant {
                builder_only: false,
                project_id,
                is_active: true,
            })
            .collect(),
        build_folders: Vec::new(),
    }
}

async fn broken_keys(pool: &SqlitePool) -> common::TestResult<usize> {
    let broken = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(pool)
        .await?;
    Ok(broken.len())
}

#[tokio::test]
async fn added_after_the_split_it_runs_and_grants_of_ones_own_are_dropped_after_it() {
    let (_dir, pool) = upgraded().await.unwrap();
    let viewer = permissions::for_user(&pool, VIEWER).await.unwrap();
    assert_eq!(viewer, granted(&[], &[]));
    let admin = users::get(&pool, ADMIN).await.unwrap();
    assert_eq!(admin.role, Role::Admin);
    assert_eq!(users::get(&pool, VIEWER).await.unwrap().role, Role::Viewer);
    assert_eq!(broken_keys(&pool).await.unwrap(), 0);
}

#[tokio::test]
async fn run_before_the_split_a_role_still_grants_folders_and_databases() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = common::folder(&pool, "F").await.unwrap().id;
    let database = common::project(&pool, "sales").await.unwrap().id;
    let input = role("Sales", vec![build(folder)], &[database]);
    let id = roles::create(&pool, &input).await.unwrap().id;
    let user = users::create(&pool, "v@x.com", "", id).await.unwrap().id;

    let perms = permissions::for_user(&pool, user).await.unwrap();
    let expected = UserPermissions {
        build_folders: vec![folder],
        ..granted(&[folder], &[database])
    };
    assert_eq!(perms, expected);
    // The split rebuilt `folders` under the role's key.
    assert_eq!(broken_keys(&pool).await.unwrap(), 0);
    let stray = sqlx::query("INSERT INTO role_folders (role_id, folder_id) VALUES (?, 999)")
        .bind(id)
        .execute(&pool)
        .await;
    assert!(stray.is_err());
}
