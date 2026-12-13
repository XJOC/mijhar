//! `020_trash.sql` on a database the earlier schema wrote: dashboards and
//! saved questions with everything that hangs on them. Nothing of it may
//! change, and no key, view or trigger may be left on the two old names, which
//! now name the views of what is not in the trash.

mod common;

use std::path::Path;

use bi_store::StoreError;
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::folders;
use sqlx::migrate::Migrator;
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};
use sqlx::{AssertSqlSafe, ConnectOptions, Connection, SqlitePool};
use tempfile::TempDir;

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

/// The last schema before the trash's own, in the plan's migration test. A
/// migration numbered under 17 that is added later runs here too.
const BEFORE_TRASH: i64 = 16;

/// Dashboard 1 has two tabs, a card with a question of its own (question 1), a
/// card of the saved question 2 and a text card. Dashboard 3 and question 7
/// were deleted, so those are the last ids given and no row holds them.
const ROWS: &str = r#"
INSERT INTO projects (name, slug, env_url_key, db_name) VALUES ('Store', 'store', 'STORE_URL', 'store');
INSERT INTO folders (id, parent_id, name) VALUES (1, NULL, 'Retail'), (2, 1, 'Sales');
INSERT INTO users (id, email) VALUES (1, 'admin@x.com');
INSERT INTO user_roles (user_id, role_id) SELECT 1, id FROM roles WHERE is_admin = 1;
INSERT INTO dashboards (id, folder_id, title, description, filters_json, updated_at) VALUES
    (1, 2, 'Revenue', 'd', '[]', '2026-01-02 00:00:00'),
    (3, 2, 'Gone', '', '[]', '2026-01-03 00:00:00');
DELETE FROM dashboards WHERE id = 3;
INSERT INTO dashboard_tabs (id, dashboard_id, name, position) VALUES (10, 1, 'a', 0), (11, 1, 'b', 1);
INSERT INTO questions (id, folder_id, project_id, title, chart_type, sql_query, updated_at) VALUES
    (1, NULL, 1, 'own', 'kpi', 'SELECT 1', '2026-01-04 00:00:00'),
    (2, 2, 1, 'saved', 'table', 'SELECT 2', '2026-01-05 00:00:00'),
    (7, 2, 1, 'gone', 'table', 'SELECT 3', '2026-01-06 00:00:00');
DELETE FROM questions WHERE id = 7;
INSERT INTO widgets (id, dashboard_id, tab_id, question_id, text_kind, body, position) VALUES
    (1, 1, 10, 1, NULL, NULL, 0),
    (2, 1, 11, 2, NULL, NULL, 1),
    (3, 1, 11, NULL, 'text', 'hello', 2);
INSERT INTO alerts (id, widget_id, name, op, limit_text, frequency, hour, state, created_by)
    VALUES (4, 1, 'Over', 'gt', '5', 'daily', 8, 'met', 1);
INSERT INTO alert_recipients (alert_id, user_id) VALUES (4, 1);
INSERT INTO alert_events (id, alert_id, kind, value_text) VALUES (5, 4, 'fired', '9');
INSERT INTO report_schedules (id, dashboard_id, name, cadence, hour, next_run_at, created_by)
    VALUES (6, 1, 'Weekly', 'daily', 8, '2027-01-01 05:00:00', 1);
INSERT INTO report_recipients (schedule_id, user_id) VALUES (6, 1);
INSERT INTO report_runs (id, schedule_id, trigger, status) VALUES (7, 6, 'manual', 'sent');
INSERT INTO public_links (id, dashboard_id, token_hash, created_by)
    VALUES (8, 1, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 1);
INSERT INTO favorites (user_id, dashboard_id) VALUES (1, 1);
INSERT INTO recent_views (user_id, kind, target) VALUES (1, 'dashboard', '1');
INSERT INTO query_logs (id, user_id, project_id, widget_id, source, duration_ms, status) VALUES
    (1, 1, 1, 1, 'dashboard', 5, 'ok'), (2, 1, 1, 2, 'public', 6, 'ok');
"#;

/// Every table the migration could touch or that hangs on one it renames. The
/// two renamed ones are read under the name each schema gives them.
const TABLES: [&str; 13] = [
    "dashboards",
    "questions",
    "dashboard_tabs",
    "widgets",
    "alerts",
    "alert_recipients",
    "alert_events",
    "report_schedules",
    "report_recipients",
    "report_runs",
    "public_links",
    "favorites",
    "recent_views",
];

async fn write_old(path: &Path) -> common::TestResult<()> {
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .connect()
        .await?;
    MIGRATOR.run_to(BEFORE_TRASH, &mut conn).await?;
    sqlx::raw_sql(ROWS).execute(&mut conn).await?;
    conn.close().await?;
    Ok(())
}

/// Every row of `table` as one JSON object per line, read with the columns the
/// old schema had.
async fn rows(
    conn: &mut SqliteConnection,
    table: &str,
    legacy: bool,
) -> common::TestResult<Vec<String>> {
    let columns: Vec<String> = sqlx::query_scalar(
        "SELECT name FROM pragma_table_info(?) WHERE name <> 'trashed_at' ORDER BY cid",
    )
    .bind(table)
    .fetch_all(&mut *conn)
    .await?;
    let pairs: Vec<String> = columns
        .iter()
        .map(|name| match (legacy && table == "widgets", name.as_str()) {
            (true, "width") => "'width', width * 6".to_owned(),
            (true, "grid_col") => "'grid_col', (grid_col - 1) * 6 + 1".to_owned(),
            _ => format!("'{name}', \"{name}\""),
        })
        .collect();
    let sql = format!(
        "SELECT json_object({}) FROM \"{table}\" ORDER BY 1",
        pairs.join(", ")
    );
    Ok(sqlx::query_scalar(AssertSqlSafe(sql))
        .fetch_all(conn)
        .await?)
}

async fn snapshot(
    conn: &mut SqliteConnection,
    upgraded: bool,
) -> common::TestResult<Vec<(&'static str, Vec<String>)>> {
    let mut found = Vec::new();
    for table in TABLES {
        let held = match table {
            "dashboards" if upgraded => "dashboards_all",
            "questions" if upgraded => "questions_all",
            other => other,
        };
        found.push((table, rows(conn, held, !upgraded).await?));
    }
    Ok(found)
}

struct Upgraded {
    _dir: TempDir,
    pool: SqlitePool,
    before: Vec<(&'static str, Vec<String>)>,
}

/// Writes the old database, reads it, and opens it as the server does.
async fn upgraded() -> common::TestResult<Upgraded> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    write_old(&path).await?;
    let mut old = SqliteConnectOptions::new()
        .filename(&path)
        .connect()
        .await?;
    let before = snapshot(&mut old, false).await?;
    old.close().await?;
    let pool = bi_store::db::open(&path).await?;
    Ok(Upgraded {
        _dir: dir,
        pool,
        before,
    })
}

#[tokio::test]
async fn every_row_keeps_its_id_and_values() -> common::TestResult<()> {
    let upgraded = upgraded().await?;
    let mut conn = upgraded.pool.acquire().await?;
    let after = snapshot(&mut conn, true).await?;
    assert_eq!(after, upgraded.before);
    let trashed: i64 = sqlx::query_scalar(
        "SELECT (SELECT COUNT(*) FROM dashboards_all WHERE trashed_at IS NOT NULL) \
         + (SELECT COUNT(*) FROM questions_all WHERE trashed_at IS NOT NULL)",
    )
    .fetch_one(&mut *conn)
    .await?;
    assert_eq!(trashed, 0);
    // What is not in the trash is what the old names read.
    for (view, table) in [
        ("dashboards", "dashboards_all"),
        ("questions", "questions_all"),
    ] {
        let kind: String = sqlx::query_scalar("SELECT type FROM sqlite_master WHERE name = ?")
            .bind(view)
            .fetch_one(&mut *conn)
            .await?;
        assert_eq!(kind, "view", "{view}");
        assert_eq!(
            rows(&mut conn, view, false).await?,
            rows(&mut conn, table, false).await?,
            "{view}"
        );
    }
    Ok(())
}

/// Every key, view and trigger followed the two tables to their new names.
async fn follows_the_new_names(pool: &SqlitePool) -> common::TestResult<()> {
    let broken: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM pragma_foreign_key_check")
        .fetch_one(pool)
        .await?;
    assert_eq!(broken, 0);
    let on: i64 = sqlx::query_scalar("PRAGMA foreign_keys")
        .fetch_one(pool)
        .await?;
    assert_eq!(on, 1);
    let old_keys: Vec<String> = sqlx::query_scalar(
        "SELECT m.name || ' -> ' || f.\"table\" FROM sqlite_master m \
         JOIN pragma_foreign_key_list(m.name) f \
         WHERE m.type = 'table' AND f.\"table\" IN ('dashboards', 'questions')",
    )
    .fetch_all(pool)
    .await?;
    assert_eq!(old_keys, Vec::<String>::new());
    // The two views of the live rows are the only place the old names stand,
    // and there as their own name.
    let stored: Vec<(String, String)> = sqlx::query_as(
        "SELECT name, sql FROM sqlite_master WHERE type IN ('view', 'trigger') \
         AND name NOT IN ('dashboards', 'questions')",
    )
    .fetch_all(pool)
    .await?;
    assert!(stored.iter().any(|(name, _)| name == "cards"));
    assert!(
        stored
            .iter()
            .any(|(name, _)| name == "drop_private_question")
    );
    for (name, sql) in stored {
        let mut words = sql.split(|c: char| !(c.is_ascii_alphanumeric() || c == '_'));
        assert!(
            !words.any(|word| word == "dashboards" || word == "questions"),
            "{name}: {sql}"
        );
    }
    Ok(())
}

#[tokio::test]
async fn keys_views_and_triggers_follow_the_tables() -> common::TestResult<()> {
    let upgraded = upgraded().await?;
    follows_the_new_names(&upgraded.pool).await
}

/// Some builds of SQLite rename the old way unless told otherwise, which would
/// leave every key on the view. The migration says which way itself.
#[tokio::test]
async fn it_does_not_lean_on_how_sqlite_was_built() -> common::TestResult<()> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    write_old(&path).await?;
    let mut conn = SqliteConnectOptions::new()
        .filename(&path)
        .foreign_keys(true)
        .pragma("legacy_alter_table", "1")
        .connect()
        .await?;
    MIGRATOR.run(&mut conn).await?;
    conn.close().await?;
    follows_the_new_names(&bi_store::db::open(&path).await?).await
}

#[tokio::test]
async fn ids_are_not_given_again_and_the_trigger_still_works() -> common::TestResult<()> {
    let upgraded = upgraded().await?;
    let pool = &upgraded.pool;
    let sales = folders::tree(pool).await?.get(2).map(|f| f.id);
    let input = DashboardInput {
        title: "New".to_owned(),
        description: String::new(),
        filters: Vec::new(),
    };
    let new = dashboards::create(pool, sales.ok_or(StoreError::NotFound)?, &input).await?;
    assert!(new.id > 3, "{}", new.id);
    let question: i64 = sqlx::query_scalar(
        "INSERT INTO questions_all (project_id, title, chart_type, sql_query) \
         VALUES (1, 'q', 'table', 'SELECT 1') RETURNING id",
    )
    .fetch_one(pool)
    .await?;
    assert!(question > 7, "{question}");

    // A card's own question still goes with the card, and a saved one stays.
    sqlx::query("DELETE FROM widgets WHERE id IN (1, 2)")
        .execute(pool)
        .await?;
    let left: Vec<i64> = sqlx::query_scalar("SELECT id FROM questions_all WHERE id IN (1, 2)")
        .fetch_all(pool)
        .await?;
    assert_eq!(left, vec![2]);
    Ok(())
}

#[tokio::test]
async fn only_a_saved_question_can_be_in_the_trash() -> common::TestResult<()> {
    let upgraded = upgraded().await?;
    let pool = &upgraded.pool;
    let trash = |id: i64| {
        sqlx::query("UPDATE questions_all SET trashed_at = datetime('now') WHERE id = ?")
            .bind(id)
            .execute(pool)
    };
    let own = trash(1).await;
    assert!(
        own.as_ref()
            .is_err_and(|err| err.to_string().contains("CHECK")),
        "{own:?}"
    );
    assert_eq!(trash(2).await?.rows_affected(), 1);
    Ok(())
}

/// What is in the trash still holds its folder and its database.
#[tokio::test]
async fn a_folder_and_a_database_are_held_by_what_is_in_the_trash() -> common::TestResult<()> {
    let upgraded = upgraded().await?;
    let pool = &upgraded.pool;
    sqlx::raw_sql(
        "DELETE FROM widgets; \
         UPDATE dashboards_all SET trashed_at = datetime('now'); \
         UPDATE questions_all SET trashed_at = datetime('now') WHERE folder_id IS NOT NULL;",
    )
    .execute(pool)
    .await?;
    assert!(matches!(
        folders::delete(pool, 2).await,
        Err(StoreError::NotEmpty)
    ));
    assert!(matches!(
        bi_store::repos::projects::delete(pool, 1).await,
        Err(StoreError::NotEmpty)
    ));
    Ok(())
}
