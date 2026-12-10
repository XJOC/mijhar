//! What SQLite itself refuses on a connection of the engine's pool: writes,
//! `ATTACH` and `VACUUM`, pragmas, functions, and what each wall does alone.

use super::*;

#[tokio::test]
async fn a_write_ddl_or_change_of_transaction_is_refused_by_sqlite_itself() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    assert_refused(
        &pool,
        &[
            "INSERT INTO customers (id, name) VALUES (9, 'x')",
            "REPLACE INTO customers (id, name) VALUES (1, 'x')",
            "WITH x AS (SELECT 8 AS id) INSERT INTO customers (id, name) SELECT id, 'x' FROM x",
            "UPDATE orders SET total = 0",
            "DELETE FROM orders",
            "CREATE TABLE t (a)",
            "CREATE TEMP TABLE t (a)",
            "CREATE TEMP VIEW v AS SELECT 1",
            "CREATE VIEW v AS SELECT 1",
            "CREATE INDEX i ON customers (city)",
            "CREATE TRIGGER g AFTER INSERT ON orders BEGIN SELECT 1; END",
            "CREATE VIRTUAL TABLE v USING fts5 (a)",
            "DROP TABLE customers",
            "DROP VIEW big_orders",
            "DROP INDEX orders_by_customer",
            "ALTER TABLE customers ADD COLUMN x",
            "ALTER TABLE customers RENAME TO c",
            "REINDEX",
            "ANALYZE",
            "BEGIN",
            "BEGIN IMMEDIATE",
            "SAVEPOINT s",
            "RELEASE s",
            "ROLLBACK",
            "COMMIT",
            // The second statement is the one refused.
            "SELECT 1; DELETE FROM orders",
        ],
    )
    .await;
}

#[tokio::test]
async fn attach_and_vacuum_are_refused_and_no_file_is_made_or_read() {
    let files = files().await;
    let before = std::fs::read(&files.other).unwrap();
    let pool = pool_for(&files.sales, 1);
    let (other, copy) = (files.other.display(), files.copy.display());
    let attaches = [
        format!("ATTACH '{other}' AS o"),
        format!("ATTACH DATABASE '{other}' AS o"),
        format!("ATTACH 'file:{other}?mode=ro' AS o"),
        "ATTACH ':memory:' AS m".to_owned(),
        // A temporary file of SQLite's own making.
        "ATTACH '' AS t".to_owned(),
        "DETACH o".to_owned(),
        format!("VACUUM INTO '{copy}'"),
        format!("VACUUM main INTO '{copy}'"),
        "VACUUM".to_owned(),
    ];
    for sql in &attaches {
        assert_eq!(code_of(&pool, sql).await, Some(AUTH), "{sql}");
    }
    // Nothing was attached, so the other file's table is unknown.
    assert_eq!(code_of(&pool, "SELECT x FROM o.secret").await, Some(ERROR));
    assert!(!files.copy.exists(), "VACUUM INTO made a file");
    assert_eq!(std::fs::read(&files.other).unwrap(), before);
}

/// Each wall of the two against `ATTACH` is enough alone, so losing one does
/// not open the other file.
#[tokio::test]
async fn the_authorizer_and_the_limit_each_stop_attach_alone() {
    let files = files().await;
    let attach = format!("ATTACH '{}' AS o", files.other.display());
    let (mut conn, mut other) = (
        SqliteConnection::connect_with(&options_for(&files.sales))
            .await
            .unwrap(),
        SqliteConnection::connect_with(&options_for(&files.sales))
            .await
            .unwrap(),
    );
    set_authorizer(conn.lock_handle().await.unwrap().as_raw_handle());
    set_limits(other.lock_handle().await.unwrap().as_raw_handle());
    for (conn, wanted) in [(&mut conn, AUTH), (&mut other, ERROR)] {
        let refused = sqlx::query(AssertSqlSafe(attach.clone()))
            .execute(&mut *conn)
            .await
            .unwrap_err();
        assert_eq!(session::result_code(&refused), Some(wanted));
    }
    // Control: with neither wall the session options let it through, which is
    // why the walls exist.
    let mut bare = SqliteConnection::connect_with(&options_for(&files.sales))
        .await
        .unwrap();
    sqlx::query(AssertSqlSafe(attach))
        .execute(&mut bare)
        .await
        .unwrap();
}

#[tokio::test]
async fn pragmas_are_refused_but_the_two_the_catalog_reads() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    assert_refused(
        &pool,
        &[
            "PRAGMA journal_mode = WAL",
            "PRAGMA query_only = OFF",
            "PRAGMA query_only",
            "PRAGMA writable_schema = ON",
            "PRAGMA user_version = 7",
            "PRAGMA user_version",
            "PRAGMA foreign_keys = OFF",
            "PRAGMA temp_store = FILE",
            "PRAGMA cache_size = 1000000",
            // The limits that hold the process, taken off.
            "PRAGMA hard_heap_limit = 0",
            "PRAGMA soft_heap_limit = 0",
            "PRAGMA threads = 4",
            "PRAGMA database_list",
            "PRAGMA table_info(customers)",
            "PRAGMA wal_checkpoint",
            "PRAGMA optimize",
            "PRAGMA integrity_check",
            "PRAGMA compile_options",
            "SELECT * FROM pragma_database_list",
            "SELECT file FROM pragma_database_list()",
            "SELECT * FROM pragma_table_info('customers')",
            "SELECT * FROM pragma_compile_options",
            "SELECT * FROM pragma_query_only",
            "SELECT * FROM pragma_data_version",
        ],
    )
    .await;
    for sql in [
        "PRAGMA table_xinfo(customers)",
        "PRAGMA foreign_key_list(orders)",
        "SELECT name FROM pragma_table_xinfo('customers')",
        "SELECT \"table\" FROM pragma_foreign_key_list('orders')",
        "SELECT name FROM sqlite_schema",
        "SELECT name FROM sqlite_master",
    ] {
        assert_eq!(code_of(&pool, sql).await, None, "{sql}");
    }
}

#[tokio::test]
async fn a_function_that_loads_code_or_reads_a_file_is_refused_by_sqlite_itself() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    // SQLite words a refused function its own way, with the plain error code.
    for sql in [
        "SELECT load_extension('x')",
        "SELECT load_extension('x', 'y')",
        "SELECT fts3_tokenizer('simple')",
        "SELECT sqlite_version()",
        "SELECT sqlite_source_id()",
        "SELECT sqlite_compileoption_used('x')",
        "SELECT zeroblob(10)",
        "SELECT randomblob(10)",
        "SELECT last_insert_rowid()",
        "SELECT changes()",
        "SELECT total_changes()",
        "SELECT length(zeroblob(10)) FROM customers",
        "SELECT name FROM customers WHERE zeroblob(1) IS NOT NULL",
        "SELECT count(*) FROM orders GROUP BY randomblob(1)",
    ] {
        let mut conn = pool.acquire().await.unwrap();
        let error = sqlx::query(AssertSqlSafe(sql.to_owned()))
            .execute(&mut *conn)
            .await
            .unwrap_err();
        assert_eq!(session::result_code(&error), Some(ERROR), "{sql}");
        assert!(
            error.to_string().contains("not authorized to use function"),
            "{sql}: {error}"
        );
    }
    // A table that describes the file's pages: the authorizer's own code.
    assert_refused(&pool, &["SELECT * FROM dbstat", "SELECT name FROM DBSTAT"]).await;
    // A view of the file that calls one is stopped, by the library's rule for
    // views before the authorizer's.
    assert_eq!(
        code_of(&pool, "SELECT * FROM unsafe_view").await,
        Some(ERROR)
    );
}

/// The library refuses `load_extension` at run time in every session, with a
/// bare "not authorized"; the authorizer says no earlier and names the
/// function. Both give result code 1, so the message tells which wall stopped
/// it.
#[tokio::test]
async fn load_extension_is_refused_by_the_authorizer_before_the_librarys_own_check() {
    let files = files().await;
    let mut bare = SqliteConnection::connect_with(&options_for(&files.sales))
        .await
        .unwrap();
    let by_library = sqlx::query("SELECT load_extension('x')")
        .execute(&mut bare)
        .await
        .unwrap_err();
    assert_eq!(session::result_code(&by_library), Some(ERROR));
    assert!(
        !by_library.to_string().contains("to use function"),
        "{by_library}"
    );
    let pool = pool_for(&files.sales, 1);
    let mut conn = pool.acquire().await.unwrap();
    let by_authorizer = sqlx::query("SELECT load_extension('x')")
        .execute(&mut *conn)
        .await
        .unwrap_err();
    assert!(
        by_authorizer
            .to_string()
            .contains("not authorized to use function: load_extension"),
        "{by_authorizer}"
    );
}

/// A known cost of a read-only authorizer: the R*Tree module prepares the
/// `INSERT` it will need to write its nodes when the table is first used, and
/// the authorizer refuses it, so the table cannot be read. The tables beside it
/// can. Allowing the statement would mean allowing a write by name.
#[tokio::test]
async fn an_rtree_table_cannot_be_read_and_the_rest_of_the_file_can() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    assert_eq!(
        code_of(&pool, "SELECT id FROM spots WHERE min_x <= 1").await,
        Some(AUTH)
    );
    // Its shadow tables are plain tables, and the connection is none the worse.
    assert_eq!(
        code_of(&pool, "SELECT count(*) FROM spots_node").await,
        None
    );
    assert_eq!(code_of(&pool, "SELECT count(*) FROM orders").await, None);
    let loaded = catalog::load(&pool, Instant::now() + Duration::from_secs(10))
        .await
        .unwrap();
    assert!(loaded.table("spots").is_none());
    assert!(loaded.table("orders").is_some());
}

#[tokio::test]
async fn every_connection_of_the_pool_has_the_walls_even_when_taken_again() {
    let files = files().await;
    let pool = pool_for(&files.sales, 3);
    let attach = format!("ATTACH '{}' AS o", files.other.display());
    // Three at once, so each is a connection of its own.
    let mut held = Vec::new();
    for _ in 0..3 {
        held.push(pool.acquire().await.unwrap());
    }
    for conn in &mut held {
        let refused = sqlx::query(AssertSqlSafe(attach.clone()))
            .execute(&mut **conn)
            .await
            .unwrap_err();
        assert_eq!(session::result_code(&refused), Some(AUTH));
    }
    drop(held);
    // Then ones the pool gives back, and ones a closed pool opens afresh.
    for _ in 0..2 {
        assert_eq!(code_of(&pool, &attach).await, Some(AUTH));
    }
    pool.close().await;
    let fresh = pool_for(&files.sales, 1);
    assert_eq!(code_of(&fresh, &attach).await, Some(AUTH));
}

#[tokio::test]
async fn a_refused_statement_is_logged_by_its_code_and_nothing_of_it() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    let log = capture_all_threads();
    let sql = format!(
        "ATTACH '{}' AS authlog_secret_name /* AUTHLOG_MARKER */",
        files.other.display()
    );
    let error = read_sql(&pool, &sql).await.unwrap_err();
    assert_eq!(error, EngineError::QueryFailed);
    let text = log.text();
    assert!(text.contains("result_code=23"), "{text}");
    for secret in ["AUTHLOG_MARKER", "authlog_secret_name", "other.db"] {
        assert!(!text.contains(secret), "{secret}: {text}");
    }
}
