//! The written roles (`011_roles.sql`) on a database that the navigation
//! schema wrote, upgraded through `db::open` as the server does.

mod common;

use std::path::Path;

use bi_store::models::{FolderPermission, ProjectPermission, UserPermissions};
use bi_store::repos::permissions;
use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection, SqlitePool};
use tempfile::TempDir;

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

const ADMIN: i64 = 1;
const VIEWER: i64 = 2;

/// A database at `010_navigation.sql` with an admin and a viewer who hold
/// project and folder grants, upgraded by `db::open`.
async fn upgraded() -> common::TestResult<(TempDir, SqlitePool)> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    write_schema(&path).await?;
    let pool = bi_store::db::open(&path).await?;
    Ok((dir, pool))
}

async fn write_schema(path: &Path) -> common::TestResult<()> {
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .connect()
        .await?;
    MIGRATOR.run_to(10, &mut conn).await?;
    sqlx::raw_sql(
        "INSERT INTO projects (name, slug, env_url_key, db_name)
             VALUES ('p', 'p', 'P_URL', 'p'), ('q', 'q', 'Q_URL', 'q');
         INSERT INTO folders (project_id, name) VALUES (1, 'f'), (2, 'g');
         INSERT INTO users (email, name, role)
             VALUES ('a@x.com', 'a', 'admin'), ('b@x.com', 'b', 'viewer');
         INSERT INTO project_permissions (user_id, project_id, all_folders, can_browse_tables)
             VALUES (1, 1, 1, 1), (2, 1, 0, 1), (2, 2, 0, 0);
         INSERT INTO folder_permissions (user_id, folder_id) VALUES (1, 1), (2, 1), (2, 2);",
    )
    .execute(&mut conn)
    .await?;
    conn.close().await?;
    Ok(())
}

fn project(
    user_id: i64,
    project_id: i64,
    all_folders: bool,
    can_browse_tables: bool,
) -> ProjectPermission {
    ProjectPermission {
        user_id,
        project_id,
        all_folders,
        can_browse_tables,
    }
}

/// The folder and project ids are equal in the rows above.
fn folder(user_id: i64, folder_id: i64) -> FolderPermission {
    FolderPermission {
        user_id,
        folder_id,
        project_id: folder_id,
    }
}

fn granted(projects: Vec<ProjectPermission>, folders: Vec<FolderPermission>) -> UserPermissions {
    UserPermissions {
        projects,
        folders,
        build_projects: Vec::new(),
        build_folders: Vec::new(),
    }
}

#[tokio::test]
async fn everyone_keeps_exactly_what_they_had() {
    let (_dir, pool) = upgraded().await.unwrap();
    let admin = granted(vec![project(ADMIN, 1, true, true)], vec![folder(ADMIN, 1)]);
    let viewer = granted(
        vec![
            project(VIEWER, 1, false, true),
            project(VIEWER, 2, false, false),
        ],
        vec![folder(VIEWER, 1), folder(VIEWER, 2)],
    );
    for (user, expected) in [(ADMIN, admin), (VIEWER, viewer)] {
        assert_eq!(permissions::for_user(&pool, user).await.unwrap(), expected);
        assert_eq!(permissions::own(&pool, user).await.unwrap(), expected);
    }
    let with_role: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE role_id IS NOT NULL")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(with_role, 0);
    let broken = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert!(broken.is_empty());
}

#[tokio::test]
async fn the_schema_gives_a_written_role_to_viewers_only() {
    let (_dir, pool) = upgraded().await.unwrap();
    sqlx::query("INSERT INTO roles (name) VALUES ('Sales')")
        .execute(&pool)
        .await
        .unwrap();
    let assign = |user: i64| {
        let pool = pool.clone();
        async move {
            sqlx::query("UPDATE users SET role_id = 1 WHERE id = ?")
                .bind(user)
                .execute(&pool)
                .await
        }
    };
    assert!(assign(ADMIN).await.is_err());
    assign(VIEWER).await.unwrap();
    // A holder cannot become an admin and keep the role.
    let promoted = sqlx::query("UPDATE users SET role = 'admin' WHERE id = ?")
        .bind(VIEWER)
        .execute(&pool)
        .await;
    assert!(promoted.is_err());
    let removed = sqlx::query("DELETE FROM roles").execute(&pool).await;
    assert!(removed.is_err());
    let build_without_all =
        sqlx::query("INSERT INTO role_projects (role_id, project_id, can_build) VALUES (1, 1, 1)")
            .execute(&pool)
            .await;
    assert!(build_without_all.is_err());
}
