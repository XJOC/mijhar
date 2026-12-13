//! `016_questions.sql` on a database the earlier schema wrote: arranged and
//! flowing cards of every kind, with an alert, a scheduled report, a public
//! link and query logs pointing at them. Nothing of it may change.

mod common;

use std::path::Path;

use bi_store::StoreError;
use bi_store::repos::widgets::{self, WidgetInput};
use bi_store::repos::{folders, projects};
use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{AssertSqlSafe, ConnectOptions, Connection, SqlitePool};
use tempfile::TempDir;

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

/// The last schema before the questions. A migration numbered under 16 that is
/// added later runs here too.
const BEFORE_QUESTIONS: i64 = 15;

/// Databases 1 and 2. Folder 2 is under project 1 and folder 3 is empty.
/// Dashboard 1 has the tabs 10 and 11, dashboard 2 has none. Card 1 is an
/// arranged SQL card with a rows source, card 2 was built in the query
/// builder, 3 is text, 4 a heading, 5 a number. Card 9 was deleted, so 9 is
/// the last id given. The text cards hold the look the server writes for one.
const ROWS: &str = r#"
INSERT INTO projects (name, slug, env_url_key, db_name) VALUES
    ('Store', 'store', 'STORE_URL', 'store'), ('People', 'people', 'PEOPLE_URL', 'people');
INSERT INTO folders (id, parent_id, name) VALUES (1, NULL, 'Retail'), (2, 1, 'Sales'), (3, 1, 'Empty');
INSERT INTO users (id, email) VALUES (1, 'admin@x.com');
INSERT INTO user_roles (user_id, role_id) SELECT 1, id FROM roles WHERE is_admin = 1;
INSERT INTO dashboards (id, folder_id, title) VALUES (1, 2, 'Revenue'), (2, 2, 'Staff');
INSERT INTO dashboard_tabs (id, dashboard_id, name, position) VALUES (10, 1, 'a', 0), (11, 1, 'b', 1);
INSERT INTO widgets (id, dashboard_id, tab_id, title, chart_type, sql_query, body,
        visual_config_json, rows_sql, position, width, height, grid_col, grid_row, project_id,
        builder_json, created_at, updated_at) VALUES
    (1, 1, 10, 'Total', 'bar', 'SELECT city, n FROM t [[WHERE city = {{city}}]]', NULL,
        '{"x":"city","y":["n"],"money":["n"],"click":"auto"}', 'SELECT * FROM t', 0, 2, 2, 1, 1, 1,
        NULL, '2026-01-01 00:00:00', '2026-01-02 00:00:00'),
    (2, 1, 10, 'Built', 'table', 'SELECT COUNT(*) AS `total` FROM `orders`', NULL,
        '{"x":null,"y":[],"money":[]}', NULL, 1, 2, 2, 3, 1, 2,
        '{"version":1,"table":"orders","joins":[],"computed":[],"conditions":[],"measures":[{"fn":"count","as":"total"}],"breakdowns":[],"columns":[],"sort":[],"limit":null}',
        '2026-01-03 00:00:00', '2026-01-03 00:00:00'),
    (3, 1, 11, '', 'text', '', 'hello', '{"x":null,"y":[],"money":[]}', NULL, 2, 4, 1, NULL, NULL,
        NULL, NULL, '2026-01-04 00:00:00', '2026-01-05 00:00:00'),
    (4, 2, NULL, '', 'heading', '', 'Sales', '{"x":null,"y":[],"money":[]}', NULL, 0, 4, 1, NULL,
        NULL, NULL, NULL, '2026-01-06 00:00:00', '2026-01-06 00:00:00'),
    (5, 2, NULL, 'Heads', 'kpi', 'SELECT 1 AS v', NULL, '{"x":null,"y":["v"]}', NULL, 1, 1, 1, NULL,
        NULL, 1, NULL, '2026-01-07 00:00:00', '2026-01-08 00:00:00'),
    (9, 2, NULL, 'Gone', 'kpi', 'SELECT 2', NULL, '{"x":null,"y":[]}', NULL, 2, 1, 1, NULL, NULL, 1,
        NULL, '2026-01-09 00:00:00', '2026-01-09 00:00:00');
DELETE FROM widgets WHERE id = 9;
INSERT INTO alerts (id, widget_id, name, op, limit_text, frequency, hour, state, created_by)
    VALUES (7, 1, 'Over', 'gt', '5', 'daily', 8, 'met', 1);
INSERT INTO alert_recipients (alert_id, user_id) VALUES (7, 1);
INSERT INTO alert_events (id, alert_id, kind, value_text) VALUES (4, 7, 'fired', '9');
INSERT INTO report_schedules (id, dashboard_id, name, cadence, hour, hidden_widgets_json,
        next_run_at, created_by)
    VALUES (3, 1, 'Weekly', 'daily', 8, '[2]', '2027-01-01 05:00:00', 1);
INSERT INTO report_recipients (schedule_id, user_id) VALUES (3, 1);
INSERT INTO report_runs (id, schedule_id, trigger, status, failed_widgets_json)
    VALUES (6, 3, 'manual', 'partial', '[{"widget_id":1,"code":"query_timeout"}]');
INSERT INTO public_links (id, dashboard_id, token_hash, created_by)
    VALUES (2, 1, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 1);
INSERT INTO query_logs (id, user_id, project_id, widget_id, source, duration_ms, status) VALUES
    (1, 1, 1, 1, 'dashboard', 5, 'ok'), (2, 1, 1, 5, 'public', 6, 'error'),
    (3, 1, 2, NULL, 'explorer', 7, 'ok');
"#;

/// The tables that point at cards, which the migration must leave as they are.
const POINTING: [&str; 8] = [
    "alerts",
    "alert_recipients",
    "alert_events",
    "report_schedules",
    "report_recipients",
    "report_runs",
    "public_links",
    "query_logs",
];

/// A card column by column. The look of a card with none is compared by what
/// it means: `money` left out and `money` empty are the same.
fn card_rows(from: &str) -> String {
    format!(
        "SELECT json_array(id, dashboard_id, tab_id, title, chart_type, sql_query, body, \
         json_patch('{{\"money\":[]}}', visual_config_json), rows_sql, position, width, height, \
         grid_col, grid_row, project_id, builder_json, created_at, updated_at) \
         FROM {from} ORDER BY id"
    )
}

struct Upgraded {
    _dir: TempDir,
    pool: SqlitePool,
    cards: Vec<String>,
    pointing: Vec<Vec<String>>,
}

/// Writes the old database, reads it, and opens it as the server does.
async fn upgraded() -> common::TestResult<Upgraded> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    write_old(&path).await?;
    let old = SqlitePool::connect_with(SqliteConnectOptions::new().filename(&path)).await?;
    // Compare every field in the current grid's units.
    let expected = card_rows("widgets")
        .replace("position, width,", "position, width * 6,")
        .replace("grid_col,", "(grid_col - 1) * 6 + 1,");
    let cards = lines(&old, &expected).await?;
    let pointing = snapshot(&old).await?;
    old.close().await;
    let pool = bi_store::db::open(&path).await?;
    Ok(Upgraded {
        _dir: dir,
        pool,
        cards,
        pointing,
    })
}

async fn write_old(path: &Path) -> common::TestResult<()> {
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .connect()
        .await?;
    MIGRATOR.run_to(BEFORE_QUESTIONS, &mut conn).await?;
    sqlx::raw_sql(ROWS).execute(&mut conn).await?;
    conn.close().await?;
    Ok(())
}

async fn lines(pool: &SqlitePool, sql: &str) -> common::TestResult<Vec<String>> {
    Ok(sqlx::query_scalar(AssertSqlSafe(sql.to_owned()))
        .fetch_all(pool)
        .await?)
}

/// Every row of the tables that point at cards.
async fn snapshot(pool: &SqlitePool) -> common::TestResult<Vec<Vec<String>>> {
    let mut tables = Vec::new();
    for table in POINTING {
        let sql = format!("SELECT name FROM pragma_table_info('{table}') ORDER BY cid");
        let columns = lines(pool, &sql).await?.join(", ");
        let sql = format!("SELECT json_array({columns}) FROM {table} ORDER BY 1");
        tables.push(lines(pool, &sql).await?);
    }
    Ok(tables)
}

async fn question_ids(pool: &SqlitePool) -> common::TestResult<Vec<i64>> {
    Ok(sqlx::query_scalar("SELECT id FROM questions ORDER BY id")
        .fetch_all(pool)
        .await?)
}

fn card_input() -> WidgetInput {
    WidgetInput {
        question_id: None,
        tab_id: None,
        title: "New".to_owned(),
        chart_type: bi_store::models::ChartType::Table,
        sql_query: "SELECT 1".to_owned(),
        body: None,
        visual_config: Default::default(),
        rows_sql: None,
        position: 5,
        width: 1,
        height: 1,
        project_id: Some(1),
        builder: None,
    }
}

#[tokio::test]
async fn every_card_reads_as_it_did_and_what_points_at_it_is_untouched() {
    let upgraded = upgraded().await.unwrap();
    let pool = &upgraded.pool;
    assert_eq!(upgraded.cards.len(), 5);
    assert_eq!(
        lines(pool, &card_rows("cards")).await.unwrap(),
        upgraded.cards
    );
    assert!(upgraded.pointing.iter().all(|rows| !rows.is_empty()));
    assert_eq!(snapshot(pool).await.unwrap(), upgraded.pointing);

    let broken = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(pool)
        .await
        .unwrap();
    assert!(broken.is_empty());
    let keys: i64 = sqlx::query_scalar("PRAGMA foreign_keys")
        .fetch_one(pool)
        .await
        .unwrap();
    assert_eq!(keys, 1);

    // A private question for each query card and none for text or heading;
    // nothing is saved yet.
    assert_eq!(question_ids(pool).await.unwrap(), [1, 2, 5]);
    let saved: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM questions WHERE folder_id IS NOT NULL OR filters_json <> '[]'",
    )
    .fetch_one(pool)
    .await
    .unwrap();
    assert_eq!(saved, 0);
}

#[tokio::test]
async fn card_ids_go_on_and_the_new_keys_hold() {
    let upgraded = upgraded().await.unwrap();
    let pool = &upgraded.pool;
    // The id of the deleted card is not given again.
    let card = widgets::create(pool, 2, &card_input()).await.unwrap();
    assert_eq!(card.id, 10);
    widgets::delete(pool, card.id).await.unwrap();
    assert_eq!(question_ids(pool).await.unwrap(), [1, 2, 5]);

    sqlx::query("UPDATE questions_all SET folder_id = 3 WHERE id = 2")
        .execute(pool)
        .await
        .unwrap();
    // A question a card shows, and a folder or database holding a question,
    // are not deleted.
    let refused = sqlx::query("DELETE FROM questions_all WHERE id = 2")
        .execute(pool)
        .await;
    assert!(refused.is_err());
    assert!(matches!(
        folders::delete(pool, 3).await,
        Err(StoreError::NotEmpty)
    ));
    assert!(matches!(
        projects::delete(pool, 2).await,
        Err(StoreError::NotEmpty)
    ));

    // Deleting a dashboard takes its private questions and keeps the saved one.
    common::delete_dashboard(pool, 1).await.unwrap();
    assert_eq!(question_ids(pool).await.unwrap(), [2, 5]);
    // The saved question still holds its folder with no card left.
    assert!(matches!(
        folders::delete(pool, 3).await,
        Err(StoreError::NotEmpty)
    ));
    sqlx::query("DELETE FROM questions_all WHERE id = 2")
        .execute(pool)
        .await
        .unwrap();
    folders::delete(pool, 3).await.unwrap();
}
