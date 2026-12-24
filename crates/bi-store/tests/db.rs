mod common;

use libsqlite3_sys as ffi;

#[tokio::test]
async fn creates_schema_in_empty_file() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let tables: Vec<String> = sqlx::query_scalar(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' \
         AND name != 'sqlite_sequence' ORDER BY name",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        tables,
        [
            "alert_events",
            "alert_recipients",
            "alerts",
            "app_settings",
            "brand_logos",
            "catalog_metrics",
            "catalog_models",
            "dashboard_tabs",
            "dashboards_all",
            "draft_imports",
            "favorites",
            "field_origins",
            "field_sources",
            "field_state",
            "folders",
            "metric_uses",
            "model_questions",
            "projects",
            "public_links",
            "query_logs",
            "questions_all",
            "recent_views",
            "report_recipients",
            "report_runs",
            "report_schedules",
            "role_field_scopes",
            "role_folders",
            "role_projects",
            "roles",
            "schema_labels",
            "sessions",
            "user_roles",
            "users",
            "widgets",
        ]
    );
    let state: Vec<(i64, i64, i64, i64, i64)> = sqlx::query_as(
        "SELECT id, revision, (SELECT count(*) FROM field_sources),
         (SELECT count(*) FROM role_field_scopes), (SELECT count(*) FROM field_origins) FROM field_state",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(state, [(1, 0, 0, 0, 0)]);
}

#[tokio::test]
async fn pragmas_apply_to_every_connection() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    // Hold several connections at once so the check is not only the first one.
    let mut conns = Vec::new();
    for _ in 0..4 {
        conns.push(pool.acquire().await.unwrap());
    }
    for conn in &mut conns {
        let fk: i64 = sqlx::query_scalar("PRAGMA foreign_keys")
            .fetch_one(&mut **conn)
            .await
            .unwrap();
        assert_eq!(fk, 1);
        let mode: String = sqlx::query_scalar("PRAGMA journal_mode")
            .fetch_one(&mut **conn)
            .await
            .unwrap();
        assert_eq!(mode, "wal");
        let cache: i64 = sqlx::query_scalar("PRAGMA cache_size")
            .fetch_one(&mut **conn)
            .await
            .unwrap();
        assert_eq!(cache, -1024);
    }
}

// A session is read on every request, and SQLite would plan that read again for
// each new value unless the connection says otherwise.
#[tokio::test]
async fn a_repeated_read_is_parsed_once_on_every_connection() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let mut conns = Vec::new();
    for _ in 0..4 {
        conns.push(pool.acquire().await.unwrap());
    }
    for conn in &mut conns {
        // The connection that ran the migrations parsed its own statements
        // again after each change of the schema, as it must.
        let before = parsed_again(conn).await.unwrap();
        for id in ["first", "second", "third"] {
            let found = bi_store::repos::sessions::find_active(&mut **conn, id)
                .await
                .unwrap();
            assert!(found.is_none());
        }
        assert_eq!(parsed_again(conn).await.unwrap(), before);
    }
}

/// How many times SQLite parsed a statement of this connection anew.
async fn parsed_again(conn: &mut sqlx::SqliteConnection) -> common::TestResult<i32> {
    let mut locked = conn.lock_handle().await?;
    let db = locked.as_raw_handle().as_ptr();
    let mut times = 0;
    let mut statement = std::ptr::null_mut();
    loop {
        // SAFETY: the handle is open and its worker thread waits while
        // `locked` lives, so the statements stay where they are meanwhile.
        unsafe {
            statement = ffi::sqlite3_next_stmt(db, statement);
            if statement.is_null() {
                return Ok(times);
            }
            times += ffi::sqlite3_stmt_status(statement, ffi::SQLITE_STMTSTATUS_REPREPARE, 0);
        }
    }
}

#[tokio::test]
async fn foreign_keys_are_enforced() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let result = sqlx::query("INSERT INTO folders (project_id, name) VALUES (999, 'orphan')")
        .execute(&pool)
        .await;
    assert!(result.is_err(), "insert with a missing parent must fail");
}

#[tokio::test]
async fn reopening_does_not_rerun_migrations() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("app.db");

    let pool = bi_store::db::open(&path).await.unwrap();
    sqlx::query("INSERT INTO users (email) VALUES ('a@x.com')")
        .execute(&pool)
        .await
        .unwrap();
    let first = applied_migrations(&pool).await;
    pool.close().await;
    assert!(first > 0, "the first open applies the migrations");

    // Compared with the first open, not a fixed number, so a new migration
    // does not need this test changed.
    let pool = bi_store::db::open(&path).await.unwrap();
    assert_eq!(applied_migrations(&pool).await, first);
    let users: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(users, 1);
}

async fn applied_migrations(pool: &sqlx::SqlitePool) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations")
        .fetch_one(pool)
        .await
        .unwrap_or(-1)
}

async fn emails(pool: &sqlx::SqlitePool) -> common::TestResult<Vec<String>> {
    Ok(sqlx::query_scalar("SELECT email FROM users ORDER BY email")
        .fetch_all(pool)
        .await?)
}

#[tokio::test]
async fn backup_copies_a_live_database() {
    let (dir, pool) = common::fresh_db().await.unwrap();
    common::viewer(&pool, "a@x.com").await.unwrap();
    common::viewer(&pool, "b@x.com").await.unwrap();
    common::project(&pool, "sales").await.unwrap();
    common::folder(&pool, "Reports").await.unwrap();

    // The pool stays open, so the rows are still in the WAL file, not yet
    // checkpointed into the main file.
    let wal = std::fs::metadata(dir.path().join("app.db-wal")).unwrap();
    assert!(wal.len() > 0);
    let dest = dir.path().join("copy.db");
    bi_store::db::backup(&dir.path().join("app.db"), dest.to_str().unwrap())
        .await
        .unwrap();

    let copy = bi_store::db::open(&dest).await.unwrap();
    assert_eq!(emails(&copy).await.unwrap(), ["a@x.com", "b@x.com"]);
    let folders: Vec<String> = sqlx::query_scalar("SELECT name FROM folders")
        .fetch_all(&copy)
        .await
        .unwrap();
    assert_eq!(folders, ["Reports"]);
    assert_eq!(emails(&pool).await.unwrap(), ["a@x.com", "b@x.com"]);
}

#[tokio::test]
async fn backup_binds_a_path_with_quotes() {
    let (dir, pool) = common::fresh_db().await.unwrap();
    common::viewer(&pool, "a@x.com").await.unwrap();

    let dest = dir.path().join("it's a \"copy\"; DROP TABLE users.db");
    bi_store::db::backup(&dir.path().join("app.db"), dest.to_str().unwrap())
        .await
        .unwrap();

    let copy = bi_store::db::open(&dest).await.unwrap();
    assert_eq!(emails(&copy).await.unwrap(), ["a@x.com"]);
    assert_eq!(emails(&pool).await.unwrap(), ["a@x.com"]);
}

#[tokio::test]
async fn backup_refuses_a_file_with_content() {
    let (dir, _pool) = common::fresh_db().await.unwrap();
    let dest = dir.path().join("keep.db");
    std::fs::write(&dest, "keep me").unwrap();

    let result = bi_store::db::backup(&dir.path().join("app.db"), dest.to_str().unwrap()).await;

    assert!(result.is_err());
    assert_eq!(std::fs::read_to_string(&dest).unwrap(), "keep me");
}

#[tokio::test]
async fn backup_never_creates_the_source() {
    let dir = tempfile::tempdir().unwrap();
    let missing = dir.path().join("missing.db");
    let dest = dir.path().join("copy.db");

    let result = bi_store::db::backup(&missing, dest.to_str().unwrap()).await;

    assert!(result.is_err());
    assert!(!missing.exists());
    assert!(!dest.exists());
}
