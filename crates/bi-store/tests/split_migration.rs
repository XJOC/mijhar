//! `014_split.sql` on a database the earlier schema wrote: two projects with
//! folders, dashboards, cards and every shape of grant, upgraded through
//! `db::open` as the server does. What each user may then see is proved
//! through the API in `bi-server` (`routes/workspace/split_tests.rs`); here,
//! the rows themselves.

mod common;

use std::path::Path;

use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{AssertSqlSafe, ConnectOptions, Connection, SqlitePool};
use tempfile::TempDir;

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

/// The last schema before the split. A migration numbered under 14 that is
/// added later runs here too.
const BEFORE_SPLIT: i64 = 13;

/// Projects 1 and 2 have folders, 3 has one folder and is off, 4 has none.
/// Folder 5 was deleted, so 5 is the last id folders gave. Cards 1 and 2 name
/// no database of their own; card 4 is a text card.
const ROWS: &str = "
INSERT INTO projects (name, slug, env_url_key, db_name, is_active, created_at) VALUES
    ('Store', 'store', 'STORE_URL', 'store', 1, '2026-01-01 00:00:00'),
    ('People', 'people', 'PEOPLE_URL', 'people', 1, '2026-01-02 00:00:00'),
    ('Archive', 'archive', 'ARCHIVE_URL', 'archive', 0, '2026-01-03 00:00:00'),
    ('Empty', 'empty', 'EMPTY_URL', 'empty', 1, '2026-01-04 00:00:00');
INSERT INTO folders (id, project_id, name, sort_order, created_at) VALUES
    (1, 1, 'Sales', 0, '2026-02-01 00:00:00'),
    (2, 1, 'Stock', 1, '2026-02-02 00:00:00'),
    (3, 2, 'Staff', 0, '2026-02-03 00:00:00'),
    (4, 3, 'Old', 0, '2026-02-04 00:00:00'),
    (5, 1, 'Gone', 2, '2026-02-05 00:00:00');
DELETE FROM folders WHERE id = 5;
INSERT INTO dashboards (id, folder_id, title) VALUES
    (1, 1, 'Revenue'), (2, 2, 'Shelves'), (3, 3, 'Headcount'), (4, 4, 'History');
INSERT INTO widgets (id, dashboard_id, title, chart_type, sql_query, visual_config_json, project_id, body) VALUES
    (1, 1, 'own', 'kpi', 'SELECT 1', '{\"x\":null,\"y\":[]}', NULL, NULL),
    (2, 3, 'second', 'table', 'SELECT 1', '{\"x\":null,\"y\":[]}', NULL, NULL),
    (3, 3, 'away', 'table', 'SELECT 1', '{\"x\":null,\"y\":[]}', 1, NULL),
    (4, 3, '', 'text', '', '{\"x\":null,\"y\":[]}', NULL, 'note'),
    (5, 1, 'other', 'bar', 'SELECT 1', '{\"x\":null,\"y\":[]}', 2, NULL);
INSERT INTO query_logs (project_id, widget_id, source, duration_ms, status) VALUES
    (1, 1, 'dashboard', 5, 'ok'), (2, 2, 'dashboard', 6, 'ok');
INSERT INTO users (id, email, name, role) VALUES
    (1, 'admin@x.com', '', 'admin'), (2, 'all@x.com', '', 'viewer'),
    (3, 'folders@x.com', '', 'viewer'), (4, 'orphan@x.com', '', 'viewer'),
    (5, 'bare@x.com', '', 'viewer');
INSERT INTO project_permissions (user_id, project_id, all_folders, can_browse_tables) VALUES
    (2, 1, 1, 0), (2, 2, 0, 1), (2, 4, 1, 0),
    (3, 1, 0, 1), (3, 2, 0, 0),
    (5, 1, 0, 0);
INSERT INTO folder_permissions (user_id, folder_id) VALUES
    (2, 2), (3, 2), (3, 3), (4, 1);
-- The roles tables of `011_roles.sql`, when it has not run yet.
CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS role_folders (
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    can_build INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (role_id, folder_id)
);
INSERT INTO roles (id, name) VALUES (1, 'Analyst');
INSERT INTO role_folders (role_id, folder_id, can_build) VALUES (1, 2, 1);
";

async fn upgraded() -> common::TestResult<(TempDir, SqlitePool)> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    write_old(&path).await?;
    let pool = bi_store::db::open(&path).await?;
    Ok((dir, pool))
}

async fn write_old(path: &Path) -> common::TestResult<()> {
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .connect()
        .await?;
    MIGRATOR.run_to(BEFORE_SPLIT, &mut conn).await?;
    sqlx::raw_sql(ROWS).execute(&mut conn).await?;
    conn.close().await?;
    Ok(())
}

async fn pairs(pool: &SqlitePool, sql: &str) -> common::TestResult<Vec<(i64, Option<i64>)>> {
    Ok(sqlx::query_as(AssertSqlSafe(sql.to_owned()))
        .fetch_all(pool)
        .await?)
}

type FolderRow = (i64, Option<i64>, String, i64, String);

#[tokio::test]
async fn each_project_with_folders_becomes_a_root_and_folders_keep_their_ids() {
    let (_dir, pool) = upgraded().await.unwrap();
    let folders: Vec<FolderRow> = sqlx::query_as(
        "SELECT id, parent_id, name, sort_order, created_at FROM folders ORDER BY id",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    let row = |id, parent, name: &str, sort, day: &str| {
        (id, parent, name.to_owned(), sort, format!("{day} 00:00:00"))
    };
    assert_eq!(
        folders,
        [
            row(1, Some(6), "Sales", 0, "2026-02-01"),
            row(2, Some(6), "Stock", 1, "2026-02-02"),
            row(3, Some(7), "Staff", 0, "2026-02-03"),
            row(4, Some(8), "Old", 0, "2026-02-04"),
            row(6, None, "Store", 0, "2026-01-01"),
            row(7, None, "People", 0, "2026-01-02"),
            row(8, None, "Archive", 0, "2026-01-03"),
        ]
    );
    assert_eq!(
        pairs(&pool, "SELECT id, folder_id FROM dashboards ORDER BY id")
            .await
            .unwrap(),
        [(1, Some(1)), (2, Some(2)), (3, Some(3)), (4, Some(4))]
    );
    // The next folder comes after every id ever given.
    let next: i64 = sqlx::query_scalar("INSERT INTO folders (name) VALUES ('new') RETURNING id")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(next, 9);
}

#[tokio::test]
async fn every_query_card_ends_on_a_database_and_keeps_its_logs() {
    let (_dir, pool) = upgraded().await.unwrap();
    assert_eq!(
        pairs(&pool, "SELECT id, project_id FROM widgets ORDER BY id")
            .await
            .unwrap(),
        [
            (1, Some(1)),
            (2, Some(2)),
            (3, Some(1)),
            (4, None),
            (5, Some(2))
        ]
    );
    assert_eq!(
        pairs(&pool, "SELECT id, widget_id FROM query_logs ORDER BY id")
            .await
            .unwrap(),
        [(1, Some(1)), (2, Some(2))]
    );
}

#[tokio::test]
async fn grants_move_to_folders_and_databases_and_roles_keep_theirs() {
    let (_dir, pool) = upgraded().await.unwrap();
    // User 2 held all folders of project 1, now its root, 6. The grant on the
    // empty project had no folder to stand on, and the orphan of user 4
    // opened nothing.
    assert_eq!(
        pairs(
            &pool,
            "SELECT user_id, folder_id FROM folder_permissions ORDER BY 1, 2"
        )
        .await
        .unwrap(),
        [(2, Some(2)), (2, Some(6)), (3, Some(2)), (3, Some(3))]
    );
    assert_eq!(
        pairs(
            &pool,
            "SELECT user_id, project_id FROM project_permissions ORDER BY 1, 2"
        )
        .await
        .unwrap(),
        [(2, Some(2)), (3, Some(1))]
    );
    let roles: Vec<(i64, i64, i64)> =
        sqlx::query_as("SELECT role_id, folder_id, can_build FROM role_folders")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(roles, [(1, 2, 1)]);
}

#[tokio::test]
async fn the_new_schema_holds_its_keys() {
    let (_dir, pool) = upgraded().await.unwrap();
    let broken = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert!(broken.is_empty());

    let columns = |table: &str| {
        let sql = format!("SELECT name FROM pragma_table_info('{table}') ORDER BY cid");
        let pool = pool.clone();
        async move {
            sqlx::query_scalar::<_, String>(AssertSqlSafe(sql))
                .fetch_all(&pool)
                .await
        }
    };
    assert_eq!(
        columns("folders").await.unwrap(),
        ["id", "parent_id", "name", "sort_order", "created_at"]
    );
    assert_eq!(
        columns("project_permissions").await.unwrap(),
        ["user_id", "project_id"]
    );
    let index: Option<String> = sqlx::query_scalar(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_folders_parent'",
    )
    .fetch_optional(&pool)
    .await
    .unwrap();
    assert!(index.is_some());
    // A folder with a folder or a dashboard in it cannot go.
    for id in [6, 1] {
        let gone = sqlx::query("DELETE FROM folders WHERE id = ?")
            .bind(id)
            .execute(&pool)
            .await;
        assert!(gone.is_err(), "folder {id}");
    }
}
