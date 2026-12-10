//! `015_roles_only.sql` on a database the earlier schema wrote, upgraded
//! through `db::open` as the server does: what each person saw, built in and
//! browsed before it, asked of the old tables, is what their one role gives
//! them after it.

mod common;

use std::collections::BTreeSet;
use std::path::Path;

use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{AssertSqlSafe, ConnectOptions, Connection, SqliteConnection, SqlitePool};
use tempfile::TempDir;

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

const BEFORE: i64 = 14;

/// Users: 1 an admin who also holds a grant of their own; 2 a viewer with a
/// role only; 3 with their own grants only; 4 with a role and their own
/// grants, some of them the same; 5 with nothing; 6 disabled with one grant;
/// 7 and 8 with the same grants; 9 with a database alone and a name too long
/// for a role. User 10 was deleted, so 10 is the last id the table gave.
const ROWS: &str = "
INSERT INTO projects (name, slug, env_url_key, db_name, is_active) VALUES
    ('a', 'a', 'A_URL', 'a', 1), ('b', 'b', 'B_URL', 'b', 1), ('off', 'off', 'OFF_URL', 'off', 0);
INSERT INTO folders (id, parent_id, name) VALUES
    (1, NULL, 'one'), (2, 1, 'two'), (3, NULL, 'three'), (4, NULL, 'four');
INSERT INTO roles (id, name) VALUES (1, 'Analyst');
INSERT INTO role_folders (role_id, folder_id, can_build) VALUES (1, 1, 0), (1, 2, 1);
INSERT INTO role_projects (role_id, project_id) VALUES (1, 1);
INSERT INTO users (id, email, name, role, role_id, is_active, password_hash, oidc_issuer, oidc_sub)
VALUES
    (1, 'admin@x.com', 'Admin', 'admin', NULL, 1, 'hash-1', NULL, NULL),
    (2, 'role@x.com', '', 'viewer', 1, 1, NULL, 'https://idp', 'sub-2'),
    (3, 'own@x.com', 'Own', 'viewer', NULL, 1, NULL, NULL, NULL),
    (4, 'both@x.com', '  ', 'viewer', 1, 1, NULL, NULL, NULL),
    (5, 'none@x.com', '', 'viewer', NULL, 1, NULL, NULL, NULL),
    (6, 'off@x.com', 'Gone', 'viewer', NULL, 0, NULL, NULL, NULL),
    (7, 'twin1@x.com', 'Twin', 'viewer', NULL, 1, NULL, NULL, NULL),
    (8, 'twin2@x.com', 'Twin', 'viewer', NULL, 1, NULL, NULL, NULL),
    (9, 'long@x.com', 'اسم طويل جدا يتجاوز الستين حرفا ولا بد ان يقص قبل ان يصير اسم دور', 'viewer', NULL, 1, NULL, NULL, NULL),
    (10, 'deleted@x.com', '', 'viewer', NULL, 1, NULL, NULL, NULL);
DELETE FROM users WHERE id = 10;
INSERT INTO folder_permissions (user_id, folder_id) VALUES
    (1, 3), (3, 3), (4, 1), (4, 2), (4, 4), (6, 4), (7, 3), (8, 3);
INSERT INTO project_permissions (user_id, project_id) VALUES
    (1, 2), (3, 2), (4, 1), (4, 3), (9, 2);
INSERT INTO sessions (id, user_id, expires_at) VALUES ('s', 2, '2999-01-01 00:00:00');
INSERT INTO dashboards (id, folder_id, title) VALUES (1, 1, 'd');
INSERT INTO public_links (dashboard_id, token_hash, created_by)
    VALUES (1, printf('%064d', 1), 1);
INSERT INTO favorites (user_id, dashboard_id) VALUES (3, 1);
";

const USERS: [i64; 9] = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/// What the old rule gave a viewer: their own grants with their role's.
const OLD_SEEN: &str = "
SELECT folder_id FROM folder_permissions WHERE user_id = ?1
UNION SELECT rf.folder_id FROM users u JOIN role_folders rf ON rf.role_id = u.role_id WHERE u.id = ?1";
const OLD_BUILT: &str = "
SELECT rf.folder_id FROM users u JOIN role_folders rf ON rf.role_id = u.role_id
 WHERE u.id = ?1 AND rf.can_build";
const OLD_BROWSED: &str = "
SELECT project_id FROM project_permissions WHERE user_id = ?1
UNION SELECT rp.project_id FROM users u JOIN role_projects rp ON rp.role_id = u.role_id
 WHERE u.id = ?1";

const NEW_SEEN: &str = "
SELECT rf.folder_id FROM user_roles ur JOIN role_folders rf ON rf.role_id = ur.role_id
 WHERE ur.user_id = ?1";
const NEW_BUILT: &str = "
SELECT rf.folder_id FROM user_roles ur JOIN role_folders rf ON rf.role_id = ur.role_id
 WHERE ur.user_id = ?1 AND rf.can_build";
const NEW_BROWSED: &str = "
SELECT rp.project_id FROM user_roles ur JOIN role_projects rp ON rp.role_id = ur.role_id
 WHERE ur.user_id = ?1";

/// Folders seen, folders built in, and databases browsed.
type Grants = [BTreeSet<i64>; 3];

async fn grants(
    conn: &mut SqliteConnection,
    user: i64,
    queries: [&'static str; 3],
) -> common::TestResult<Grants> {
    let mut found: Grants = Default::default();
    for (set, sql) in found.iter_mut().zip(queries) {
        let ids: Vec<i64> = sqlx::query_scalar(sql)
            .bind(user)
            .fetch_all(&mut *conn)
            .await?;
        set.extend(ids);
    }
    Ok(found)
}

async fn write_old(path: &Path, extra: &'static str) -> common::TestResult<Vec<Grants>> {
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .connect()
        .await?;
    MIGRATOR.run_to(BEFORE, &mut conn).await?;
    sqlx::raw_sql(ROWS).execute(&mut conn).await?;
    let mut before = Vec::new();
    for user in USERS {
        before.push(grants(&mut conn, user, [OLD_SEEN, OLD_BUILT, OLD_BROWSED]).await?);
    }
    if !extra.is_empty() {
        sqlx::query("PRAGMA foreign_keys = OFF")
            .execute(&mut conn)
            .await?;
        sqlx::raw_sql(extra).execute(&mut conn).await?;
    }
    conn.close().await?;
    Ok(before)
}

async fn upgraded() -> common::TestResult<(TempDir, SqlitePool, Vec<Grants>)> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    let before = write_old(&path, "").await?;
    let pool = bi_store::db::open(&path).await?;
    Ok((dir, pool, before))
}

async fn strings(pool: &SqlitePool, sql: &str) -> common::TestResult<Vec<String>> {
    Ok(sqlx::query_scalar(AssertSqlSafe(sql.to_owned()))
        .fetch_all(pool)
        .await?)
}

#[tokio::test]
async fn everyone_sees_builds_and_browses_what_they_did() {
    let (_dir, pool, before) = upgraded().await.unwrap();
    let mut conn = pool.acquire().await.unwrap();
    for (user, old) in USERS.into_iter().zip(before) {
        // The admin's grants meant nothing and are dropped with the table.
        if user == 1 {
            continue;
        }
        let new = grants(&mut conn, user, [NEW_SEEN, NEW_BUILT, NEW_BROWSED])
            .await
            .unwrap();
        assert_eq!(new, old, "user {user}");
    }
}

/// `user id: role name (is_admin)`, by user.
const HELD: &str = "
SELECT u.id || ': ' || r.name || ' (' || r.is_admin || ')'
  FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
 ORDER BY u.id";

#[tokio::test]
async fn each_person_holds_one_role_and_only_grants_of_their_own_make_a_new_one() {
    let (_dir, pool, _) = upgraded().await.unwrap();
    assert_eq!(
        strings(&pool, HELD).await.unwrap(),
        [
            "1: مدير (1)",
            "2: Analyst (0)",
            "3: صلاحيات Own (3) (0)",
            "4: صلاحيات both@x.com (4) (0)",
            "5: مشاهد (0)",
            "6: صلاحيات Gone (6) (0)",
            "7: صلاحيات Twin (7) (0)",
            "8: صلاحيات Twin (8) (0)",
            "9: صلاحيات اسم طويل جدا يتجاوز الستين حرفا ولا بد ان يقص قب (9) (0)",
        ]
    );
    // The admin role and "مشاهد" are granted nothing, and a long name fits.
    let granted: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM roles r WHERE r.name IN ('مدير', 'مشاهد') AND \
         (EXISTS (SELECT 1 FROM role_folders f WHERE f.role_id = r.id) \
          OR EXISTS (SELECT 1 FROM role_projects p WHERE p.role_id = r.id))",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(granted, 0);
    let longest: i64 = sqlx::query_scalar("SELECT MAX(length(name)) FROM roles")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(longest <= 60, "{longest}");
    // The role a person held keeps its grants as they were.
    let analyst: i64 = sqlx::query_scalar(
        "SELECT (SELECT COUNT(*) FROM role_folders WHERE role_id = 1) \
         + (SELECT COUNT(*) FROM role_projects WHERE role_id = 1)",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(analyst, 3);
}

#[tokio::test]
async fn the_new_schema_keeps_the_people_and_what_points_at_them() {
    let (_dir, pool, _) = upgraded().await.unwrap();
    let broken = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert!(broken.is_empty());
    assert_eq!(
        strings(
            &pool,
            "SELECT name FROM pragma_table_info('users') ORDER BY cid"
        )
        .await
        .unwrap(),
        [
            "id",
            "email",
            "name",
            "oidc_issuer",
            "oidc_sub",
            "is_active",
            "created_at",
            "updated_at",
            "password_hash"
        ]
    );
    let gone = "SELECT name FROM sqlite_master \
                WHERE name IN ('folder_permissions', 'project_permissions', 'users_new')";
    assert!(strings(&pool, gone).await.unwrap().is_empty());
    type Kept = (String, Option<String>, Option<String>, bool);
    let kept: Vec<Kept> = sqlx::query_as(
        "SELECT email, password_hash, oidc_sub, is_active FROM users WHERE id IN (1, 2, 6) \
         ORDER BY id",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    let text = |t: &str| Some(t.to_owned());
    assert_eq!(
        kept,
        [
            ("admin@x.com".to_owned(), text("hash-1"), None, true),
            ("role@x.com".to_owned(), None, text("sub-2"), true),
            ("off@x.com".to_owned(), None, None, false),
        ]
    );
    for (table, rows) in [("sessions", 1), ("public_links", 1), ("favorites", 1)] {
        let sql = format!("SELECT COUNT(*) FROM {table}");
        let count: i64 = sqlx::query_scalar(AssertSqlSafe(sql))
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(count, rows, "{table}");
    }
    // The id of the deleted person is not given out again.
    let next: i64 =
        sqlx::query_scalar("INSERT INTO users (email) VALUES ('new@x.com') RETURNING id")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(next, 11);
}

#[tokio::test]
async fn the_keys_hold_one_role_a_person_and_one_admin_role() {
    let (_dir, pool, _) = upgraded().await.unwrap();
    let refused = [
        "INSERT INTO user_roles (user_id, role_id) VALUES (5, 1)",
        "INSERT INTO roles (name, is_admin) VALUES ('second', 1)",
        "INSERT INTO user_roles (user_id, role_id) VALUES (999, 1)",
        "DELETE FROM roles WHERE name = 'Analyst'",
    ];
    for sql in refused {
        assert!(sqlx::query(sql).execute(&pool).await.is_err(), "{sql}");
    }
    // Deleting a person takes their role assignment with them.
    sqlx::query("DELETE FROM users WHERE id = 5")
        .execute(&pool)
        .await
        .unwrap();
    let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM user_roles WHERE user_id = 5")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(left, 0);
    // Every connection enforces foreign keys again.
    let on: i64 = sqlx::query_scalar("PRAGMA foreign_keys")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(on, 1);
}

/// A key that points nowhere rolls the whole change back.
#[tokio::test]
async fn a_broken_key_leaves_the_database_as_it_was() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("app.db");
    let stray = "INSERT INTO role_folders (role_id, folder_id) VALUES (1, 999)";
    write_old(&path, stray).await.unwrap();
    assert!(bi_store::db::open(&path).await.is_err());

    let mut conn = SqliteConnectOptions::new()
        .filename(&path)
        .connect()
        .await
        .unwrap();
    let tables: Vec<String> = sqlx::query_scalar(
        "SELECT name FROM sqlite_master \
         WHERE name IN ('folder_permissions', 'project_permissions', 'user_roles', 'user_accounts') \
         ORDER BY name",
    )
    .fetch_all(&mut conn)
    .await
    .unwrap();
    assert_eq!(tables, ["folder_permissions", "project_permissions"]);
    let roles: Vec<String> = sqlx::query_scalar("SELECT name FROM roles ORDER BY id")
        .fetch_all(&mut conn)
        .await
        .unwrap();
    assert_eq!(roles, ["Analyst"]);
    let admins: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE role = 'admin'")
        .fetch_one(&mut conn)
        .await
        .unwrap();
    assert_eq!(admins, 1);
    conn.close().await.unwrap();
}
