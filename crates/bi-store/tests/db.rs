mod common;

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
            "dashboards",
            "folder_permissions",
            "folders",
            "project_permissions",
            "projects",
            "query_logs",
            "sessions",
            "users",
            "widgets",
        ]
    );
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
    sqlx::query("INSERT INTO users (email, role) VALUES ('a@x.com', 'admin')")
        .execute(&pool)
        .await
        .unwrap();
    pool.close().await;

    let pool = bi_store::db::open(&path).await.unwrap();
    let applied: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(applied, 1);
    let users: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(users, 1);
}
