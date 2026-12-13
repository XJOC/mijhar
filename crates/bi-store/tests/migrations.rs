//! Upgrading a database that an earlier schema wrote, through `db::open` as
//! the server does when it starts.

mod common;

use std::path::Path;

use bi_store::models::ChartType;
use bi_store::repos::{projects, widgets};
use sqlx::error::ErrorKind;
use sqlx::migrate::Migrator;
use sqlx::sqlite::{SqliteConnectOptions, SqliteQueryResult};
use sqlx::{AssertSqlSafe, ConnectOptions, Connection, SqliteConnection, SqlitePool};
use tempfile::TempDir;

// The same files `db::open` embeds, so what runs here counts as applied
// when it opens the database.
static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

/// A database at `001_init.sql` with one dashboard holding a `kpi` widget
/// (id 1) and a `line` widget (id 2), upgraded by `db::open`.
async fn upgraded_from_first_schema() -> common::TestResult<(TempDir, SqlitePool)> {
    upgraded_from(1).await
}

/// The same rows written at schema `version`, then upgraded by `db::open`.
async fn upgraded_from(version: i64) -> common::TestResult<(TempDir, SqlitePool)> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    write_schema(&path, version).await?;
    let pool = bi_store::db::open(&path).await?;
    Ok((dir, pool))
}

async fn write_schema(path: &Path, version: i64) -> common::TestResult<()> {
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .connect()
        .await?;
    MIGRATOR.run_to(version, &mut conn).await?;
    sqlx::raw_sql(
        "INSERT INTO projects (name, slug, env_url_key, db_name) VALUES ('p', 'p', 'P_URL', 'p');
         INSERT INTO folders (project_id, name) VALUES (1, 'f');
         INSERT INTO dashboards (folder_id, title) VALUES (1, 'd');
         INSERT INTO widgets (dashboard_id, title, chart_type, sql_query, visual_config_json)
             VALUES (1, 'count', 'kpi', 'SELECT 1', '{\"x\":null,\"y\":[]}'),
                    (1, 'daily', 'line', 'SELECT 1', '{\"x\":null,\"y\":[]}');
         INSERT INTO query_logs (project_id, widget_id, source, duration_ms, status)
             VALUES (1, 1, 'dashboard', 5, 'ok'), (1, 2, 'export', 7, 'ok'), (1, NULL, 'editor', 9, 'ok');",
    )
    .execute(&mut conn)
    .await?;
    conn.close().await?;
    Ok(())
}

fn check_failed(result: Result<SqliteQueryResult, sqlx::Error>) -> bool {
    matches!(result, Err(sqlx::Error::Database(db)) if db.kind() == ErrorKind::CheckViolation)
}

// The column has no reader in the code since the layout became one setting
// for the organization, so the tests read it directly.
async fn stored_layout(pool: &SqlitePool) -> common::TestResult<String> {
    Ok(
        sqlx::query_scalar("SELECT layout FROM dashboards WHERE id = 1")
            .fetch_one(pool)
            .await?,
    )
}

#[tokio::test]
async fn kpi_widgets_get_one_row_and_dashboards_are_seamed() {
    let (_dir, pool) = upgraded_from_first_schema().await.unwrap();

    assert_eq!(stored_layout(&pool).await.unwrap(), "seamed");
    let sizes: Vec<_> = widgets::list(&pool, 1)
        .await
        .unwrap()
        .iter()
        .map(|w| (w.chart_type, w.height))
        .collect();
    assert_eq!(sizes, [(ChartType::Kpi, 1), (ChartType::Line, 2)]);
}

#[tokio::test]
async fn the_checks_reject_values_outside_their_range() {
    let (_dir, pool) = upgraded_from_first_schema().await.unwrap();

    for height in [0, 4] {
        let result = sqlx::query("UPDATE widgets SET height = ? WHERE id = 2")
            .bind(height)
            .execute(&pool)
            .await;
        assert!(check_failed(result), "height {height}");
    }
    let result = sqlx::query("UPDATE dashboards_all SET layout = 'grid' WHERE id = 1")
        .execute(&pool)
        .await;
    assert!(check_failed(result));
    assert_eq!(widgets::list(&pool, 1).await.unwrap()[1].height, 2);

    // The ends of each range still pass.
    for height in [1, 3] {
        sqlx::query("UPDATE widgets SET height = ? WHERE id = 2")
            .bind(height)
            .execute(&pool)
            .await
            .unwrap();
    }
    sqlx::query("UPDATE dashboards_all SET layout = 'spaced' WHERE id = 1")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(stored_layout(&pool).await.unwrap(), "spaced");
}

#[tokio::test]
async fn widgets_written_before_they_had_a_project_get_their_dashboards() {
    let (_dir, pool) = upgraded_from(2).await.unwrap();

    let stored: Vec<Option<i64>> = sqlx::query_scalar("SELECT project_id FROM cards ORDER BY id")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(stored, [Some(1), Some(1)]);
    for widget in widgets::list(&pool, 1).await.unwrap() {
        assert_eq!(widget.project_id, Some(1));
    }
}

type StoredWidget = (
    i64,
    i64,
    String,
    String,
    String,
    String,
    i64,
    i64,
    i64,
    Option<i64>,
    String,
    String,
);

const STORED_WIDGETS: &str = "SELECT id, dashboard_id, title, chart_type, sql_query, \
    visual_config_json, position, width, height, project_id, created_at, updated_at \
    FROM widgets ORDER BY id";

/// The same columns once a card's content is its question's.
const STORED_CARDS: &str = "SELECT id, dashboard_id, title, chart_type, sql_query, \
    visual_config_json, position, width, height, project_id, created_at, updated_at \
    FROM cards ORDER BY id";

const LOG_LINKS: &str = "SELECT id, widget_id FROM query_logs ORDER BY id";

/// The tabs migration rebuilds `widgets`, and dropping the old table clears
/// `query_logs.widget_id`; the log rows must come out linked as they went in.
#[tokio::test]
async fn the_rebuild_keeps_every_card_by_its_number_and_its_log_links() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("app.db");
    write_schema(&path, 3).await.unwrap();
    let mut conn = SqliteConnectOptions::new()
        .filename(&path)
        .connect()
        .await
        .unwrap();
    let cards_before: Vec<StoredWidget> = sqlx::query_as(STORED_WIDGETS)
        .fetch_all(&mut conn)
        .await
        .unwrap();
    let links_before: Vec<(i64, Option<i64>)> = sqlx::query_as(LOG_LINKS)
        .fetch_all(&mut conn)
        .await
        .unwrap();
    conn.close().await.unwrap();
    assert_eq!(cards_before.len(), 2);
    assert_eq!(links_before, [(1, Some(1)), (2, Some(2)), (3, None)]);

    let pool = bi_store::db::open(&path).await.unwrap();
    let cards: Vec<StoredWidget> = sqlx::query_as(STORED_CARDS).fetch_all(&pool).await.unwrap();
    // The split writes down the database each card read by default.
    let cards_after: Vec<StoredWidget> = cards_before
        .into_iter()
        .map(|mut card| {
            card.7 *= 6;
            card.9 = Some(1);
            card
        })
        .collect();
    assert_eq!(cards, cards_after);
    let links: Vec<(i64, Option<i64>)> = sqlx::query_as(LOG_LINKS).fetch_all(&pool).await.unwrap();
    assert_eq!(links, links_before);
    for widget in widgets::list(&pool, 1).await.unwrap() {
        assert_eq!((widget.tab_id, widget.body), (None, None));
    }

    let index: Option<String> = sqlx::query_scalar(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_widgets_dashboard'",
    )
    .fetch_optional(&pool)
    .await
    .unwrap();
    assert!(index.is_some());
    let leftovers: Vec<String> = sqlx::query_scalar(
        "SELECT name FROM sqlite_temp_master WHERE name = 'log_widgets' \
         UNION SELECT name FROM sqlite_master WHERE name = 'widgets_new'",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert!(leftovers.is_empty());

    // The links still follow the foreign key: deleting a card clears its logs' link only.
    widgets::delete(&pool, 1).await.unwrap();
    let links: Vec<(i64, Option<i64>)> = sqlx::query_as(LOG_LINKS).fetch_all(&pool).await.unwrap();
    assert_eq!(links, [(1, None), (2, Some(2)), (3, None)]);
}

#[tokio::test]
async fn a_chart_type_the_enum_does_not_know_is_read_as_an_error() {
    let (_dir, pool) = upgraded_from(3).await.unwrap();

    sqlx::query(
        "UPDATE questions_all SET chart_type = 'donut' \
         WHERE id = (SELECT question_id FROM widgets WHERE id = 2)",
    )
    .execute(&pool)
    .await
    .unwrap();
    assert!(widgets::get(&pool, 2).await.is_err());
    assert!(widgets::list(&pool, 1).await.is_err());
    assert!(widgets::get(&pool, 1).await.is_ok());
}

/// A card row as the schema takes it: a question's, or a text or heading
/// card's `text_kind` and `body`.
async fn insert_card(
    pool: &SqlitePool,
    (question_id, text_kind, body): (Option<i64>, Option<&str>, Option<String>),
    (width, height): (i64, i64),
) -> Result<SqliteQueryResult, sqlx::Error> {
    sqlx::query(
        "INSERT INTO widgets (dashboard_id, question_id, text_kind, body, width, height) \
         VALUES (1, ?, ?, ?, ?, ?)",
    )
    .bind(question_id)
    .bind(text_kind)
    .bind(body)
    .bind(width)
    .bind(height)
    .execute(pool)
    .await
}

#[tokio::test]
async fn the_checks_hold_text_and_heading_cards_to_their_shape() {
    let (_dir, pool) = upgraded_from(3).await.unwrap();
    let some = |text: &str| Some(text.to_owned());
    let question: i64 = sqlx::query_scalar(
        "INSERT INTO questions_all (project_id, title, chart_type, sql_query, visual_config_json) \
         VALUES (1, 'q', 'combo', 'SELECT 1', '{\"x\":null,\"y\":[]}') RETURNING id",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    let text = |body| (None, Some("text"), body);
    let heading = |body| (None, Some("heading"), body);

    let refused = [
        (text(None), (2, 2)),
        (text(some("")), (2, 2)),
        (text(some(&"t".repeat(5001))), (2, 2)),
        // A card is a question or text, and not neither.
        ((Some(question), Some("text"), some("hi")), (2, 2)),
        ((Some(question), None, some("stray")), (2, 2)),
        ((None, None, None), (2, 2)),
        ((None, Some("bar"), some("hi")), (2, 2)),
        (heading(some("")), (24, 1)),
        (heading(some(&"h".repeat(121))), (24, 1)),
        (heading(some("two\nlines")), (24, 1)),
        (heading(some("narrow")), (3, 1)),
        (heading(some("tall")), (24, 2)),
    ];
    for (card, size) in refused {
        let label = format!("{card:?} {size:?}");
        let result = insert_card(&pool, card, size).await;
        assert!(check_failed(result), "{label}");
    }
    // A text card holds no content of a question.
    let as_question = sqlx::query(
        "INSERT INTO questions_all (project_id, title, chart_type, sql_query) \
         VALUES (1, '', 'text', '')",
    )
    .execute(&pool)
    .await;
    assert!(check_failed(as_question));

    for (card, size) in [
        (text(some(&"t".repeat(5000))), (1, 1)),
        (heading(some(&"h".repeat(120))), (24, 1)),
        ((Some(question), None, None), (2, 2)),
    ] {
        insert_card(&pool, card, size).await.unwrap();
    }
    // The two seeded cards are untouched by the refusals.
    assert_eq!(widgets::list(&pool, 1).await.unwrap().len(), 5);
}

#[tokio::test]
async fn cards_written_before_the_builder_stay_and_carry_no_definition() {
    let (_dir, pool) = upgraded_from(5).await.unwrap();

    let stored: Vec<(i64, Option<String>)> =
        sqlx::query_as("SELECT id, builder_json FROM cards ORDER BY id")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(stored, [(1, None), (2, None)]);
    assert_eq!(widgets::list(&pool, 1).await.unwrap().len(), 2);

    let labels: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM schema_labels")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(labels, 0);
}

async fn label(
    pool: &SqlitePool,
    table: &str,
    column: &str,
    text: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO schema_labels (project_id, table_name, column_name, label) VALUES (1, ?, ?, ?)",
    )
    .bind(table)
    .bind(column)
    .bind(text)
    .execute(pool)
    .await
    .map(|_| ())
}

#[tokio::test]
async fn the_label_checks_hold_names_to_their_lengths() {
    let (_dir, pool) = upgraded_from(5).await.unwrap();

    label(&pool, "orders", "", "Orders").await.unwrap();
    label(&pool, "orders", "created_at", &"c".repeat(60))
        .await
        .unwrap();
    label(&pool, &"t".repeat(64), &"c".repeat(64), "long names")
        .await
        .unwrap();

    for (table, column, text) in [
        ("", "", "empty table name"),
        ("orders", "x", ""),
        ("orders", "x", "   "),
    ] {
        let result = label(&pool, table, column, text).await;
        assert!(
            matches!(&result, Err(sqlx::Error::Database(db)) if db.kind() == ErrorKind::CheckViolation),
            "{table:?} {column:?} {text:?}"
        );
    }
    let too_long = [
        label(&pool, &"t".repeat(65), "", "table").await,
        label(&pool, "orders", &"c".repeat(65), "column").await,
        label(&pool, "orders", "y", &"l".repeat(61)).await,
    ];
    assert!(too_long.iter().all(|result| result.is_err()));
    // The same table and column twice is one name, not two.
    assert!(label(&pool, "orders", "", "Again").await.is_err());
}

#[tokio::test]
async fn deleting_a_project_deletes_its_labels() {
    let (_dir, pool) = upgraded_from(5).await.unwrap();
    sqlx::raw_sql(
        "INSERT INTO projects (name, slug, env_url_key, db_name) VALUES ('q', 'q', 'Q_URL', 'q');
         INSERT INTO schema_labels (project_id, table_name, label) VALUES (1, 'orders', 'Orders'), (2, 'orders', 'Orders');
         DELETE FROM projects WHERE id = 2;",
    )
    .execute(&pool)
    .await
    .unwrap();

    let left: Vec<i64> = sqlx::query_scalar("SELECT project_id FROM schema_labels")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(left, [1]);
}

/// Rows in every table that points at `projects`, plus a project that was
/// created and deleted, so the id counter is ahead of the last row.
const EXTRA_ROWS: &str = "
    INSERT INTO projects (name, slug, env_url_key, db_name) VALUES ('q', 'q', 'Q_URL', 'q');
    INSERT INTO projects (name, slug, env_url_key, db_name) VALUES ('gone', 'gone', 'G_URL', 'g');
    DELETE FROM projects WHERE slug = 'gone';
    INSERT INTO users (email, role) VALUES ('a@x.com', 'viewer');
    INSERT INTO folders (project_id, name) VALUES (2, 'g');
    INSERT INTO dashboards (folder_id, title) VALUES (2, 'e');
    INSERT INTO widgets (dashboard_id, title, chart_type, sql_query, project_id, visual_config_json)
        VALUES (2, 'cross', 'kpi', 'SELECT 1', 1, '{\"x\":null,\"y\":[]}');
    INSERT INTO project_permissions (user_id, project_id) VALUES (1, 1), (1, 2);
    INSERT INTO folder_permissions (user_id, folder_id) VALUES (1, 1), (1, 2);
    INSERT INTO query_logs (project_id, source, duration_ms, status) VALUES (2, 'export', 3, 'ok');";

const TABLES_ON_PROJECTS: [&str; 7] = [
    "projects",
    "folders",
    "dashboards",
    "widgets",
    "project_permissions",
    "folder_permissions",
    "query_logs",
];

/// Every row of the tables above as JSON text, over the columns the table
/// had at schema 5 (the columns later migrations add are left out), so the
/// dump taken before and after is comparable.
async fn dump(conn: &mut SqliteConnection) -> Result<Vec<(String, Vec<String>)>, sqlx::Error> {
    let mut dumped = Vec::new();
    for table in TABLES_ON_PROJECTS {
        let columns: Vec<String> = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
            "SELECT name FROM pragma_table_info('{table}') \
             WHERE name NOT IN ('db_host', 'db_port', 'db_user', 'db_password_enc', 'rows_sql', \
             'builder_json', 'grid_col', 'grid_row')"
        )))
        .fetch_all(&mut *conn)
        .await?;
        let pairs: Vec<String> = columns.iter().map(|c| format!("'{c}', \"{c}\"")).collect();
        let rows: Vec<String> = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
            "SELECT json_object({}) FROM {table} ORDER BY rowid",
            pairs.join(", ")
        )))
        .fetch_all(&mut *conn)
        .await?;
        dumped.push((table.to_owned(), rows));
    }
    Ok(dumped)
}

#[tokio::test]
async fn the_projects_rebuild_keeps_every_row_and_every_link() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("app.db");
    write_schema(&path, 5).await.unwrap();
    let mut conn = SqliteConnectOptions::new()
        .filename(&path)
        .foreign_keys(true)
        .connect()
        .await
        .unwrap();
    sqlx::raw_sql(EXTRA_ROWS).execute(&mut conn).await.unwrap();
    let before = dump(&mut conn).await.unwrap();
    conn.close().await.unwrap();
    assert_eq!(before[0].1.len(), 2);

    // Compared before `014_split.sql`, which changes these tables on purpose
    // and is tested in `split_migration.rs`.
    let mut conn = SqliteConnectOptions::new()
        .filename(&path)
        .foreign_keys(true)
        .connect()
        .await
        .unwrap();
    MIGRATOR.run_to(13, &mut conn).await.unwrap();
    assert_eq!(dump(&mut conn).await.unwrap(), before);
    conn.close().await.unwrap();

    let pool = bi_store::db::open(&path).await.unwrap();

    let broken: Vec<(String,)> = sqlx::query_as("SELECT \"table\" FROM pragma_foreign_key_check")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert!(broken.is_empty());

    // Every connection the pool opens enforces foreign keys again.
    let mut held = Vec::new();
    for _ in 0..4 {
        let mut conn = pool.acquire().await.unwrap();
        let on: i64 = sqlx::query_scalar("PRAGMA foreign_keys")
            .fetch_one(&mut *conn)
            .await
            .unwrap();
        assert_eq!(on, 1);
        held.push(conn);
    }
    drop(held);

    // The deleted project's id (3) is not given out again.
    let fresh = projects::create(&pool, &common::project_input("fresh"))
        .await
        .unwrap();
    assert_eq!(fresh.id, 4);
    assert_eq!((fresh.db_host, fresh.db_password_enc), (None, None));
}

/// `008_drill_share.sql` rebuilds `query_logs` to take its source list out of
/// the `CHECK`. Nothing that was logged may change, and the next row must
/// not reuse a number a deleted row held.
#[tokio::test]
async fn the_drill_migration_keeps_every_log_and_its_numbering() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("app.db");
    write_schema(&path, 6).await.unwrap();
    let mut conn = SqliteConnectOptions::new()
        .filename(&path)
        .connect()
        .await
        .unwrap();
    // The newest row is deleted, as the cleanup task deletes old ones, so
    // the counter stands above the largest row that is left.
    sqlx::raw_sql(
        "INSERT INTO query_logs (project_id, widget_id, source, duration_ms, status)
             VALUES (1, 1, 'explorer', 3, 'ok'), (1, 2, 'dashboard', 4, 'ok');
         DELETE FROM query_logs WHERE id = 5;",
    )
    .execute(&mut conn)
    .await
    .unwrap();
    let before: Vec<(i64, Option<i64>, String, i64, String, String)> =
        sqlx::query_as(LOGS).fetch_all(&mut conn).await.unwrap();
    conn.close().await.unwrap();
    let sources: Vec<&str> = before.iter().map(|log| log.2.as_str()).collect();
    assert_eq!(sources, ["dashboard", "export", "editor", "explorer"]);

    let pool = bi_store::db::open(&path).await.unwrap();
    let after: Vec<(i64, Option<i64>, String, i64, String, String)> =
        sqlx::query_as(LOGS).fetch_all(&pool).await.unwrap();
    assert_eq!(after, before);

    let index: Option<String> = sqlx::query_scalar(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_query_logs_created'",
    )
    .fetch_optional(&pool)
    .await
    .unwrap();
    assert!(index.is_some());
    let broken: Vec<(String, Option<i64>, String, Option<i64>)> =
        sqlx::query_as("PRAGMA foreign_key_check")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert!(broken.is_empty());

    // The list of sources is the enum's now, so a new one needs no migration.
    for source in ["drill", "public"] {
        let logged = sqlx::query(
            "INSERT INTO query_logs (project_id, source, duration_ms, status) \
             VALUES (1, ?, 1, 'ok')",
        )
        .bind(source)
        .execute(&pool)
        .await;
        assert!(logged.is_ok(), "{source}");
    }
    let ids: Vec<i64> = sqlx::query_scalar("SELECT id FROM query_logs WHERE id > 4 ORDER BY id")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(ids, [6, 7]);
    let status = sqlx::query(
        "INSERT INTO query_logs (project_id, source, duration_ms, status) \
         VALUES (1, 'drill', 1, 'lost')",
    )
    .execute(&pool)
    .await;
    assert!(check_failed(status));
}

const LOGS: &str = "SELECT id, widget_id, source, duration_ms, status, created_at \
    FROM query_logs ORDER BY id";

#[tokio::test]
async fn a_card_gets_a_rows_source_that_is_null_or_not_blank() {
    let (_dir, pool) = upgraded_from(6).await.unwrap();

    let stored: Vec<Option<String>> = sqlx::query_scalar("SELECT rows_sql FROM cards")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(stored, [None, None]);
    // SQLite's `trim` strips spaces only; the repository's `not_blank` covers the rest.
    for blank in ["", "   "] {
        let result = sqlx::query("UPDATE questions_all SET rows_sql = ?")
            .bind(blank)
            .execute(&pool)
            .await;
        assert!(check_failed(result), "{blank:?}");
    }
    sqlx::query("UPDATE questions_all SET rows_sql = 'SELECT 1'")
        .execute(&pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn public_links_hold_a_hash_and_follow_their_dashboard() {
    let (_dir, pool) = upgraded_from(6).await.unwrap();
    sqlx::raw_sql("INSERT INTO users (email, name) VALUES ('a@x.com', 'a');")
        .execute(&pool)
        .await
        .unwrap();

    let link = |hash: String| async {
        sqlx::query(
            "INSERT INTO public_links (dashboard_id, token_hash, created_by) VALUES (1, ?, 1)",
        )
        .bind(hash)
        .execute(&pool)
        .await
    };
    assert!(check_failed(link("short".to_owned()).await));
    link("a".repeat(64)).await.unwrap();
    assert!(link("a".repeat(64)).await.is_err());

    let defaults: (String, Option<String>) =
        sqlx::query_as("SELECT filters_json, last_opened_at FROM public_links")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(defaults, ("{}".to_owned(), None));

    sqlx::query("DELETE FROM dashboards_all WHERE id = 1")
        .execute(&pool)
        .await
        .unwrap();
    let left: i64 = sqlx::query_scalar("SELECT count(*) FROM public_links")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(left, 0);
}

#[tokio::test]
async fn the_alerts_migration_leaves_every_earlier_row_and_key_intact() {
    let (_dir, pool) = upgraded_from(8).await.unwrap();
    sqlx::raw_sql(
        "INSERT INTO users (email, name) VALUES ('a@x.com', 'a');
         INSERT INTO report_schedules (dashboard_id, name, cadence, hour, created_by)
             VALUES (1, 'weekly', 'daily', 8, 1);
         INSERT INTO report_recipients (schedule_id, user_id) VALUES (1, 1);
         INSERT INTO report_runs (schedule_id, trigger, status) VALUES (1, 'manual', 'sending');
         INSERT INTO alerts (widget_id, name, op, limit_text, frequency, created_by)
             VALUES (1, 'a', 'gt', '5', 'hourly', 1);
         INSERT INTO alert_recipients (alert_id, user_id) VALUES (1, 1);
         INSERT INTO alert_events (alert_id, kind) VALUES (1, 'fired');",
    )
    .execute(&pool)
    .await
    .unwrap();

    let broken: Vec<(String,)> = sqlx::query_as("SELECT \"table\" FROM pragma_foreign_key_check")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert!(broken.is_empty(), "{broken:?}");
    let (dashboards, widgets, logs): (i64, i64, i64) = sqlx::query_as(
        "SELECT (SELECT COUNT(*) FROM dashboards), (SELECT COUNT(*) FROM widgets), \
         (SELECT COUNT(*) FROM query_logs)",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!((dashboards, widgets, logs), (1, 2, 3));

    // Deleting the dashboard takes its reports and, through its cards, the
    // alerts, with everything that hangs from them.
    sqlx::query("DELETE FROM dashboards_all WHERE id = 1")
        .execute(&pool)
        .await
        .unwrap();
    for table in [
        "report_schedules",
        "report_recipients",
        "report_runs",
        "alerts",
        "alert_recipients",
        "alert_events",
    ] {
        let left: i64 = sqlx::query_scalar(AssertSqlSafe(format!("SELECT COUNT(*) FROM {table}")))
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(left, 0, "{table}");
    }
}

#[tokio::test]
async fn the_alerts_checks_reject_what_the_contract_forbids() {
    let (_dir, pool) = upgraded_from(8).await.unwrap();
    sqlx::raw_sql("INSERT INTO users (email, name) VALUES ('a@x.com', 'a');")
        .execute(&pool)
        .await
        .unwrap();
    let report = |cadence: &'static str, weekdays: i64, month_day: Option<i64>, hour: i64| {
        let pool = pool.clone();
        async move {
            sqlx::query(
                "INSERT INTO report_schedules \
                 (dashboard_id, name, cadence, weekdays, month_day, hour, created_by) \
                 VALUES (1, 'r', ?, ?, ?, ?, 1)",
            )
            .bind(cadence)
            .bind(weekdays)
            .bind(month_day)
            .bind(hour)
            .execute(&pool)
            .await
        }
    };
    assert!(check_failed(report("yearly", 0, None, 8).await));
    assert!(check_failed(report("daily", 128, None, 8).await));
    assert!(check_failed(report("monthly", 0, Some(29), 8).await));
    assert!(check_failed(report("daily", 1, None, 24).await));
    report("monthly", 0, Some(-1), 23).await.unwrap();

    let alert = |sql: &'static str| {
        let pool = pool.clone();
        async move { sqlx::query(sql).execute(&pool).await }
    };
    assert!(check_failed(alert("INSERT INTO alerts (widget_id, name, op, frequency, created_by) VALUES (1, ' ', 'rows', 'hourly', 1)").await));
    assert!(check_failed(alert("INSERT INTO alerts (widget_id, name, op, limit_text, frequency, created_by) VALUES (1, 'a', 'rows', '5', 'hourly', 1)").await));
    assert!(check_failed(alert("INSERT INTO alerts (widget_id, name, op, frequency, created_by) VALUES (1, 'a', 'gt', 'hourly', 1)").await));
    assert!(check_failed(alert("INSERT INTO alerts (widget_id, name, op, limit_text, frequency, hour, created_by) VALUES (1, 'a', 'gt', '5', 'daily', 24, 1)").await));
    assert!(check_failed(alert("INSERT INTO alerts (widget_id, name, op, limit_text, frequency, created_by) VALUES (1, 'a', 'gt', '5', 'daily', 1)").await));
    assert!(check_failed(alert("INSERT INTO alerts (widget_id, name, op, limit_text, frequency, retry_attempt, created_by) VALUES (1, 'a', 'gt', '5', 'hourly', 3, 1)").await));
    alert("INSERT INTO alerts (widget_id, name, op, limit_text, frequency, hour, created_by) VALUES (1, 'a', 'lt', '5.5', 'daily', 23, 1)")
        .await
        .unwrap();
    assert!(check_failed(
        alert("INSERT INTO alert_events (alert_id, kind) VALUES (1, 'sent')").await
    ));
}
