//! Upgrading a database that an earlier schema wrote, through `db::open` as
//! the server does when it starts.

mod common;

use std::path::Path;

use bi_store::models::{ChartType, Layout};
use bi_store::repos::{dashboards, widgets};
use sqlx::error::ErrorKind;
use sqlx::migrate::Migrator;
use sqlx::sqlite::{SqliteConnectOptions, SqliteQueryResult};
use sqlx::{ConnectOptions, Connection, SqlitePool};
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

#[tokio::test]
async fn kpi_widgets_get_one_row_and_dashboards_are_seamed() {
    let (_dir, pool) = upgraded_from_first_schema().await.unwrap();

    assert_eq!(
        dashboards::get(&pool, 1).await.unwrap().layout,
        Layout::Seamed
    );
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
    let result = sqlx::query("UPDATE dashboards SET layout = 'grid' WHERE id = 1")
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
    sqlx::query("UPDATE dashboards SET layout = 'spaced' WHERE id = 1")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        dashboards::get(&pool, 1).await.unwrap().layout,
        Layout::Spaced
    );
}

#[tokio::test]
async fn widgets_written_before_they_had_a_project_follow_their_dashboard() {
    let (_dir, pool) = upgraded_from(2).await.unwrap();

    let stored: Vec<Option<i64>> = sqlx::query_scalar("SELECT project_id FROM widgets ORDER BY id")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(stored, [None, None]);
    for widget in widgets::list(&pool, 1).await.unwrap() {
        assert_eq!(widget.project_id, None);
        let found = widgets::get(&pool, widget.id).await.unwrap();
        assert_eq!((found.dashboard_project_id, found.project_id), (1, 1));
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
    let cards: Vec<StoredWidget> = sqlx::query_as(STORED_WIDGETS)
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(cards, cards_before);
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

    sqlx::query("UPDATE widgets SET chart_type = 'donut' WHERE id = 2")
        .execute(&pool)
        .await
        .unwrap();
    assert!(widgets::get(&pool, 2).await.is_err());
    assert!(widgets::list(&pool, 1).await.is_err());
    assert!(widgets::get(&pool, 1).await.is_ok());
}

async fn insert_card(
    pool: &SqlitePool,
    (chart_type, sql, body): (&str, &str, Option<String>),
    (width, height): (i64, i64),
) -> Result<SqliteQueryResult, sqlx::Error> {
    sqlx::query(
        "INSERT INTO widgets (dashboard_id, title, chart_type, sql_query, body, width, height, \
         visual_config_json) VALUES (1, '', ?, ?, ?, ?, ?, '{\"x\":null,\"y\":[]}')",
    )
    .bind(chart_type)
    .bind(sql)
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

    let refused = [
        (("text", "", None), (2, 2)),
        (("text", "", some("")), (2, 2)),
        (("text", "", some(&"t".repeat(5001))), (2, 2)),
        (("text", "SELECT 1", some("hi")), (2, 2)),
        (("bar", "SELECT 1", some("stray")), (2, 2)),
        (("heading", "", some("")), (4, 1)),
        (("heading", "", some(&"h".repeat(121))), (4, 1)),
        (("heading", "", some("two\nlines")), (4, 1)),
        (("heading", "", some("narrow")), (3, 1)),
        (("heading", "", some("tall")), (4, 2)),
    ];
    for (card, size) in refused {
        let label = format!("{card:?} {size:?}");
        let result = insert_card(&pool, card, size).await;
        assert!(check_failed(result), "{label}");
    }
    let with_project = sqlx::query(
        "INSERT INTO widgets (dashboard_id, title, chart_type, sql_query, body, project_id) \
         VALUES (1, '', 'text', '', 'hi', 1)",
    )
    .execute(&pool)
    .await;
    assert!(check_failed(with_project));

    for (card, size) in [
        (("text", "", some(&"t".repeat(5000))), (1, 1)),
        (("heading", "", some(&"h".repeat(120))), (4, 1)),
        (("combo", "SELECT 1", None), (2, 2)),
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
        sqlx::query_as("SELECT id, builder_json FROM widgets ORDER BY id")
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
