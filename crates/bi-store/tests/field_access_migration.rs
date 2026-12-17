mod common;

use std::path::Path;

use bi_store::{StoreError, db};
use common::TestResult;
use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{AssertSqlSafe, ConnectOptions, Connection, Executor, SqliteConnection, SqlitePool};
use tempfile::TempDir;

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

const GRANTS: &str = "
INSERT INTO projects (id, name, slug, env_url_key, db_name, is_active) VALUES
    (1, 'Sales', 'sales', 'SALES_URL', 'sales', 1), (2, 'Old', 'old', 'OLD_URL', 'old', 0);
INSERT INTO roles (id, name) VALUES (10, 'Analysts'), (11, 'Builders'), (12, 'Readers');
INSERT INTO role_projects (role_id, project_id) VALUES (10, 1), (10, 2), (11, 1);
";

const LEVELS: &str =
    "UPDATE role_projects SET builder_only = 1 WHERE role_id = 11 OR project_id = 2";

const CONTENT: &str = "
INSERT INTO folders (id, name) VALUES (1, 'Reports');
INSERT INTO role_folders (role_id, folder_id, can_build) VALUES (10, 1, 1), (12, 1, 0);
INSERT INTO users (id, email) VALUES (1, 'a@example.test'), (2, 'b@example.test'), (3, 'c@example.test');
INSERT INTO user_roles (user_id, role_id) VALUES (1, 10), (2, 11), (3, 12);
INSERT INTO sessions (id, user_id, expires_at) VALUES ('sample', 1, '2099-01-01 00:00:00');
INSERT INTO dashboards_all (id, folder_id, title) VALUES (1, 1, 'Revenue');
INSERT INTO dashboard_tabs (id, dashboard_id, name) VALUES (1, 1, 'Totals');
INSERT INTO questions_all (id, folder_id, project_id, title, chart_type, sql_query) VALUES
    (1, 1, 1, 'Saved', 'table', 'SELECT 1'), (2, NULL, 2, 'Private', 'kpi', 'SELECT 2');
INSERT INTO widgets (id, dashboard_id, tab_id, question_id) VALUES (1, 1, 1, 1), (2, 1, 1, 2);
INSERT INTO draft_imports VALUES (1, hex(zeroblob(32)), 1, '[1]');
INSERT INTO public_links (dashboard_id, token_hash, created_by) VALUES (1, hex(zeroblob(32)), 1);
";

const ASSISTANT: &str = r#"
UPDATE roles SET assistant_policy = '{"folder_id":1,"project_id":1,"table":"orders",
    "fields":[{"label":"Total","column":"amount","operation":"sum"}]}' WHERE id = 10;
UPDATE sessions SET edit_reviews_json = '[{"id":1}]', assistant_hash = 'sample-hash',
    assistant_scope = '{"link":"sample","role_id":10,"policy_hash":"sample","fields":[0]}',
    assistant_until = 2000000000, assistant_window = 1999999980, assistant_calls = 2,
    assistant_review = 'sample-review', assistant_review_until = 1999999990;
"#;

async fn installed(path: &Path, version: i64) -> TestResult<SqliteConnection> {
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .connect()
        .await?;
    MIGRATOR.run_to(version, &mut conn).await?;
    sqlx::raw_sql(GRANTS).execute(&mut conn).await?;
    if version >= 23 {
        conn.execute(LEVELS).await?;
    }
    sqlx::raw_sql(CONTENT).execute(&mut conn).await?;
    if version >= 25 {
        sqlx::raw_sql(ASSISTANT).execute(&mut conn).await?;
    }
    Ok(conn)
}

// Keep the old projection so columns added by intermediate migrations don't mask changes.
async fn snapshot(conn: &mut SqliteConnection) -> TestResult<Vec<(String, Vec<String>)>> {
    let mut before = Vec::new();
    let tables = "projects roles role_projects folders role_folders users user_roles sessions
                  dashboards_all dashboard_tabs questions_all widgets draft_imports public_links";
    for table in tables.split_whitespace() {
        let columns: String = sqlx::query_scalar(
            "SELECT group_concat(name, ', ' ORDER BY cid) FROM pragma_table_info(?)",
        )
        .bind(table)
        .fetch_one(&mut *conn)
        .await?;
        let sql = format!("SELECT json_array({columns}) FROM {table} ORDER BY 1");
        let rows = sqlx::query_scalar(AssertSqlSafe(sql.as_str()))
            .fetch_all(&mut *conn)
            .await?;
        before.push((sql, rows));
    }
    Ok(before)
}

async fn check_integrity(conn: &mut SqliteConnection) -> TestResult<()> {
    assert!(
        sqlx::query("PRAGMA foreign_key_check")
            .fetch_optional(&mut *conn)
            .await?
            .is_none()
    );
    let result: Vec<String> = sqlx::query_scalar("PRAGMA integrity_check")
        .fetch_all(conn)
        .await?;
    assert_eq!(result, ["ok"]);
    Ok(())
}

#[tokio::test]
async fn upgrades_preserve_existing_access_sessions_and_content_on_both_opens() -> TestResult<()> {
    for version in [22, 23, 25] {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("app.db");
        let mut old = installed(&path, version).await?;
        let before = snapshot(&mut old).await?;
        old.close().await?;

        for _ in 0..2 {
            let pool = db::open(&path).await?;
            for (sql, expected) in &before {
                let actual: Vec<String> = sqlx::query_scalar(AssertSqlSafe(sql.as_str()))
                    .fetch_all(&pool)
                    .await?;
                assert_eq!(&actual, expected, "from {version}: {sql}");
            }
            let grants: Vec<(i64, i64, bool)> = sqlx::query_as(
                "SELECT role_id, project_id, builder_only FROM role_projects ORDER BY 1, 2",
            )
            .fetch_all(&pool)
            .await?;
            let limited = version >= 23;
            assert_eq!(grants, [(10, 1, false), (10, 2, limited), (11, 1, limited)]);
            let state: Vec<(i64, i64, i64, i64)> = sqlx::query_as(
                "SELECT id, revision, (SELECT count(*) FROM field_sources),
                 (SELECT count(*) FROM role_field_scopes) FROM field_state",
            )
            .fetch_all(&pool)
            .await?;
            assert_eq!(state, [(1, 0, 0, 0)]);
            check_integrity(&mut *pool.acquire().await?).await?;
            pool.close().await;
        }
    }
    Ok(())
}

#[tokio::test]
async fn a_failed_migration_leaves_the_old_schema_and_rows_intact() -> TestResult<()> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    let mut old = installed(&path, 25).await?;
    // Fail after the DDL, at the last write of the migration transaction.
    sqlx::raw_sql(
        "CREATE TRIGGER reject_migration BEFORE INSERT ON _sqlx_migrations WHEN NEW.version = 26
         BEGIN SELECT RAISE(ABORT, 'forced migration failure'); END;",
    )
    .execute(&mut old)
    .await?;
    let schema = "SELECT json_array(type, name, sql) FROM sqlite_schema ORDER BY 1";
    let before: Vec<String> = sqlx::query_scalar(schema).fetch_all(&mut old).await?;
    let rows = snapshot(&mut old).await?;
    old.close().await?;
    let result = db::open(&path).await;
    assert!(
        matches!(result, Err(StoreError::Migrate(ref error))
        if error.to_string().contains("forced migration failure")),
        "{result:?}"
    );

    let mut conn = SqliteConnectOptions::new()
        .filename(&path)
        .connect()
        .await?;
    let after: Vec<String> = sqlx::query_scalar(schema).fetch_all(&mut conn).await?;
    assert_eq!(before, after);
    assert_eq!(rows, snapshot(&mut conn).await?);
    let latest: i64 = sqlx::query_scalar("SELECT MAX(version) FROM _sqlx_migrations")
        .fetch_one(&mut conn)
        .await?;
    assert_eq!(latest, 25);
    check_integrity(&mut conn).await?;
    conn.execute("DROP TRIGGER reject_migration").await?;
    conn.close().await?;
    db::open(&path).await?.close().await;
    Ok(())
}

async fn granted() -> TestResult<(TempDir, SqlitePool)> {
    let (dir, pool) = common::fresh_db().await?;
    sqlx::raw_sql(GRANTS).execute(&pool).await?;
    pool.execute(LEVELS).await?;
    pool.execute("INSERT INTO field_sources VALUES (1, 7, 0)")
        .await?;
    Ok((dir, pool))
}

async fn rejected(pool: &SqlitePool, sql: &'static str) -> TestResult<()> {
    let error = sqlx::query(sql).execute(pool).await.err().ok_or(sql)?;
    // SQLite's extended constraint codes all have SQLITE_CONSTRAINT in the low byte.
    let code = error
        .as_database_error()
        .and_then(|db| db.code())
        .ok_or(sql)?;
    assert_eq!(code.parse::<i32>()? & 0xff, 19, "{sql}: {error}");
    Ok(())
}

#[tokio::test]
async fn sources_and_revisions_enforce_their_domains() -> TestResult<()> {
    let (_dir, pool) = granted().await?;
    for sql in [
        "INSERT INTO field_state (id, revision) VALUES (2, 0)",
        "INSERT INTO field_state (id, revision) VALUES (1, 1)",
        "UPDATE field_state SET revision = -1",
        "UPDATE field_state SET revision = 0.5",
        "UPDATE field_state SET lock_revision = -1",
        "UPDATE field_state SET lock_revision = 0.5",
        "UPDATE field_state SET lock_revision = NULL",
        "UPDATE field_state SET lock_revision = 9223372036854775807, revision = 1",
        "DELETE FROM field_state",
        "INSERT INTO field_sources VALUES (99, 1, 0)",
        "INSERT INTO field_sources VALUES (1, 8, 0)",
        "INSERT INTO field_sources VALUES (2, 0, 0)",
        "INSERT INTO field_sources VALUES (2, 1.5, 0)",
        "INSERT INTO field_sources VALUES (2, 1, 2)",
        "UPDATE field_sources SET project_id = 2",
        "DELETE FROM field_sources",
    ] {
        rejected(&pool, sql).await?;
    }
    pool.execute("UPDATE field_state SET revision = revision + 1")
        .await?;
    pool.execute("UPDATE field_sources SET source_revision = 8, suspended = 1")
        .await?;
    Ok(())
}

#[tokio::test]
async fn scopes_require_both_parents_and_are_indexed_by_project() -> TestResult<()> {
    let (_dir, pool) = granted().await?;
    for sql in [
        "INSERT INTO role_field_scopes VALUES (12, 1, 'all', NULL)",
        "INSERT INTO role_field_scopes VALUES (10, 2, 'all', NULL)",
    ] {
        rejected(&pool, sql).await?;
    }
    let all = "INSERT INTO role_field_scopes VALUES (10, 1, 'all', NULL)";
    pool.execute(all).await?;
    rejected(&pool, all).await?;
    let indexed: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM pragma_index_list('role_field_scopes') i
         JOIN pragma_index_info(i.name) c WHERE c.seqno = 0 AND c.name = 'project_id')",
    )
    .fetch_one(&pool)
    .await?;
    assert!(indexed);
    pool.execute("DELETE FROM projects WHERE id = 1").await?;
    let left: (i64, i64) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM field_sources), (SELECT count(*) FROM role_field_scopes)",
    )
    .fetch_one(&pool)
    .await?;
    assert_eq!(left, (0, 0));
    check_integrity(&mut *pool.acquire().await?).await
}

#[tokio::test]
async fn selected_needs_a_nonempty_json_array_of_at_most_64_kib() -> TestResult<()> {
    let (_dir, pool) = granted().await?;
    for sql in [
        "INSERT INTO role_field_scopes VALUES (11, 1, 'none', NULL)",
        "INSERT INTO role_field_scopes VALUES (11, 1, 'all', '[1]')",
        "INSERT INTO role_field_scopes VALUES (11, 1, 'selected', NULL)",
        "INSERT INTO role_field_scopes VALUES (11, 1, 'selected', '[]')",
        "INSERT INTO role_field_scopes VALUES (11, 1, 'selected', '{}')",
        "INSERT INTO role_field_scopes VALUES (11, 1, 'selected', 'null')",
        "INSERT INTO role_field_scopes VALUES (11, 1, 'selected', '[1,]')",
        "INSERT INTO role_field_scopes VALUES (11, 1, 'selected', '[')",
        "INSERT INTO role_field_scopes VALUES (11, 1, 'selected', '[1]' || char(0) || 'bad')",
    ] {
        rejected(&pool, sql).await?;
    }
    let insert = "INSERT INTO role_field_scopes VALUES (11, 1, 'selected', ?)";
    let tables = |count| format!("[{}]", vec!["{}"; count].join(","));
    let boundary = format!(r#"["{}"]"#, "ع".repeat(32766));
    assert_eq!(boundary.len(), 65536);
    for invalid in [format!("{boundary} "), tables(65)] {
        let error = sqlx::query(insert)
            .bind(invalid)
            .execute(&pool)
            .await
            .unwrap_err();
        assert!(error.as_database_error().unwrap().is_check_violation());
    }
    sqlx::query(insert).bind(boundary).execute(&pool).await?;
    sqlx::query("UPDATE role_field_scopes SET selection_json = ?")
        .bind(tables(64))
        .execute(&pool)
        .await?;
    Ok(())
}

#[tokio::test]
async fn selected_and_sql_are_incompatible_in_both_write_directions() -> TestResult<()> {
    let (_dir, pool) = granted().await?;
    let insert = "INSERT INTO role_field_scopes VALUES (10, 1, 'selected', '[1]')";
    rejected(&pool, insert).await?;
    pool.execute("INSERT INTO role_field_scopes VALUES (10, 1, 'all', NULL), (11, 1, 'all', NULL)")
        .await?;
    let select =
        "UPDATE role_field_scopes SET mode = 'selected', selection_json = '[1]' WHERE role_id = 10";
    rejected(&pool, select).await?;
    pool.execute("UPDATE role_projects SET builder_only = 1 WHERE role_id = 10 AND project_id = 1")
        .await?;
    pool.execute(select).await?;
    let sql_grant = "UPDATE role_projects SET builder_only = 0";
    for sql in [
        sql_grant,
        "INSERT OR REPLACE INTO role_projects VALUES (10, 1, 0)",
        "INSERT OR REPLACE INTO role_projects VALUES (10, 1, NULL)",
        "UPDATE OR REPLACE role_projects SET builder_only = NULL WHERE role_id = 10",
    ] {
        rejected(&pool, sql).await?;
    }
    let grants: Vec<bool> = sqlx::query_scalar("SELECT builder_only FROM role_projects")
        .fetch_all(&pool)
        .await?;
    assert_eq!(grants, [true; 3]);
    pool.execute("UPDATE role_field_scopes SET mode = 'all', selection_json = NULL")
        .await?;
    pool.execute(sql_grant).await?;
    Ok(())
}

#[tokio::test]
async fn revoking_the_last_grant_keeps_the_source_even_while_inactive() -> TestResult<()> {
    let (_dir, pool) = granted().await?;
    sqlx::raw_sql(
        "INSERT INTO role_field_scopes VALUES (11, 1, 'selected', '[1]');
         UPDATE projects SET is_active = 0 WHERE id = 1;
         DELETE FROM role_projects WHERE project_id = 1;
         INSERT INTO roles (name) VALUES ('New role');",
    )
    .execute(&pool)
    .await?;
    let grants: i64 = sqlx::query_scalar("SELECT count(*) FROM role_projects WHERE project_id = 1")
        .fetch_one(&pool)
        .await?;
    assert_eq!(grants, 0);
    rejected(&pool, "DELETE FROM field_sources").await?;
    pool.execute("INSERT INTO role_projects VALUES (11, 1, 0)")
        .await?;
    let rows: Vec<(i64, i64, bool, i64)> = sqlx::query_as(
        "SELECT project_id, source_revision, suspended, (SELECT count(*) FROM role_field_scopes)
         FROM field_sources",
    )
    .fetch_all(&pool)
    .await?;
    assert_eq!(rows, [(1, 7, false, 0)]);
    check_integrity(&mut *pool.acquire().await?).await
}
