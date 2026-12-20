//! Upgrade a populated 2.11 store through the same entry point as server startup.

mod common;

use bi_store::models::FieldSourceState::{Blocked, Ready};
use bi_store::repos::locks::{self, AlertCard};
use bi_store::repos::permissions::{self, selection};
use bi_store::repos::{
    alerts, catalog, dashboards, public_links, questions, reports, schema_labels, tabs, trash,
    widgets,
};
use bi_store::{StoreError, db};
use common::TestResult;
use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection, SqliteConnection, SqlitePool};

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

#[tokio::test]
async fn catalog_upgrade_preserves_field_access_pins_and_stopped_references() -> TestResult<()> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("app.db");
    let mut old = SqliteConnectOptions::new()
        .filename(&path)
        .create_if_missing(true)
        .foreign_keys(true)
        .connect()
        .await?;
    MIGRATOR.run_to(29, &mut old).await?;
    sqlx::raw_sql(LEGACY).execute(&mut old).await?;
    let version: i64 = sqlx::query_scalar("SELECT max(version) FROM _sqlx_migrations")
        .fetch_one(&mut old)
        .await?;
    assert_eq!(version, 29);
    let before = revisions(&mut old).await?;
    assert!(before.0 > 0 && before.1 > 0);
    old.close().await?;

    let pool = db::open(&path).await?;
    let mut conn = pool.acquire().await?;
    assert_eq!(revisions(&mut conn).await?, before);
    let counts: (i64, i64, i64, i64) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM catalog_models), (SELECT count(*) FROM model_questions),
                (SELECT count(*) FROM catalog_metrics), (SELECT count(*) FROM metric_uses)",
    )
    .fetch_one(&mut *conn)
    .await?;
    assert_eq!(counts, (0, 0, 0, 0));
    drop(conn);
    check_field_access(&pool).await?;
    check_pins_and_titles(&pool).await?;
    check_keys(&pool).await?;

    // A metric can first be placed after the upgrade, using the existing builder question.
    place_and_stop(&pool).await?;
    pool.close().await;

    let pool = db::open(&path).await?;
    check_field_access(&pool).await?;
    check_pins_and_titles(&pool).await?;
    check_stopped_reference(&pool).await?;
    check_keys(&pool).await?;
    pool.close().await;
    Ok(())
}

async fn revisions(conn: &mut SqliteConnection) -> TestResult<(i64, i64, i64)> {
    Ok(sqlx::query_as(
        "SELECT revision, lock_revision, write_revision FROM field_state WHERE id = 1",
    )
    .fetch_one(conn)
    .await?)
}

async fn check_keys(pool: &SqlitePool) -> TestResult<()> {
    let enabled: bool = sqlx::query_scalar("PRAGMA foreign_keys")
        .fetch_one(pool)
        .await?;
    assert!(enabled);
    let broken: Option<String> = sqlx::query_scalar("PRAGMA foreign_key_check")
        .fetch_optional(pool)
        .await?;
    assert_eq!(broken, None);
    Ok(())
}

// Pins belong to the unprotected project. Activating protection on that project
// would already have revoked the link and paused its deliveries in 2.11.
const LEGACY: &str = r#"
INSERT INTO projects (id, name, slug, env_url_key, db_name) VALUES
    (1, 'Restricted', 'restricted', 'TEST_ONE', 'restricted'),
    (2, 'Suspended', 'suspended', 'TEST_TWO', 'suspended'),
    (3, 'Sales', 'sales', 'TEST_THREE', 'sales');
INSERT INTO roles (id, name) VALUES (10, 'Readers'), (11, 'Authors');
INSERT INTO users (id, email) VALUES
    (1, 'reader@example.test'), (2, 'author@example.test'), (3, 'admin@example.test');
INSERT INTO user_roles VALUES (1, 10), (2, 11);
INSERT INTO user_roles SELECT 3, id FROM roles WHERE is_admin = 1;
INSERT INTO role_projects (role_id, project_id, builder_only) VALUES
    (10, 1, 1), (11, 1, 0), (11, 2, 0);
INSERT INTO field_sources VALUES (1, 7, 0), (2, 9, 1);
INSERT INTO field_origins VALUES (1, X'0102030405060708090A0B0C0D0E0F101112131415161718191A1B1C');
INSERT INTO role_field_scopes VALUES
    (10, 1, 'selected', '[{"name":"orders","columns":[{"name":"city","column_type":"varchar(80)"}]}]'),
    (11, 1, 'all', NULL), (11, 2, 'all', NULL);
INSERT INTO schema_labels VALUES (1, 'orders', 'city', 'Order city');
INSERT INTO folders (id, name) VALUES (5, 'Reports');
INSERT INTO dashboards_all (id, folder_id, title, filters_json) VALUES
    (20, 5, 'Branch totals',
     '[{"name":"branch","label":"Branch","kind":"text","multiple":false,"allowed_values":["A","B","C"]}]'),
    (21, 5, 'Private totals', '[]');
INSERT INTO dashboard_tabs (id, dashboard_id, name, position) VALUES
    (30, 20, 'Overview', 0), (31, 20, 'Details', 1);
INSERT INTO questions_all
    (id, folder_id, project_id, title, chart_type, sql_query, visual_config_json, builder_json)
VALUES
    (40, 5, 3, 'Order count', 'kpi', 'SELECT COUNT(*) FROM orders WHERE branch = {{branch}}',
     '{"x":null,"y":[]}', NULL),
    (41, 5, 3, 'Order lines', 'table', 'SELECT `orders`.`gross`,
       `orders`.`returns`,
       `orders`.`branch`
FROM `orders`', '{"x":null,"y":[]}',
     '{"version":1,"table":"orders","joins":[],"computed":[],"conditions":[],"measures":[],
       "breakdowns":[],"columns":[{"table":"orders","name":"gross"},{"table":"orders","name":"returns"},
       {"table":"orders","name":"branch"}],"sort":[],"limit":null}');
UPDATE questions_all SET filters_json = (SELECT filters_json FROM dashboards_all WHERE id = 20)
    WHERE id = 40;
INSERT INTO widgets (id, dashboard_id, tab_id, question_id) VALUES (50, 20, 30, 40);
INSERT INTO widgets (id, dashboard_id, tab_id, text_kind, body, width, height)
    VALUES (51, 20, 31, 'heading', 'Order details', 24, 1);
INSERT INTO public_links (dashboard_id, token_hash, filters_json, created_by)
    VALUES (20, hex(zeroblob(32)), '{"branch":["A"]}', 3);
INSERT INTO report_schedules
    (id, dashboard_id, name, cadence, weekdays, hour, filters_json, created_by, paused_at)
    VALUES (60, 20, 'Summary', 'daily', 127, 8, '{"branch":["B"]}', 3, '2026-12-01 08:00:00');
INSERT INTO alerts
    (id, widget_id, name, op, limit_text, frequency, filters_json, created_by, paused_at)
    VALUES (61, 50, 'Limit', 'gt', '10', 'hourly', '{"branch":["C"]}', 3, '2026-12-02 08:00:00');
INSERT INTO report_recipients (schedule_id, user_id) VALUES (60, 3);
INSERT INTO alert_recipients (alert_id, user_id) VALUES (61, 3);
"#;

async fn check_field_access(pool: &SqlitePool) -> TestResult<()> {
    let mut conn = pool.acquire().await?;
    let reader = permissions::for_user_in(&mut conn, 1).await?;
    assert!(reader.databases.is_empty());
    assert_eq!(reader.field_sources.get(&1), Some(&Ready));
    assert_eq!(reader.field_sources.get(&2), Some(&Blocked));
    let scope = selection::selected_in(&mut conn, 1, 1)
        .await?
        .ok_or("missing selected scope")?;
    assert_eq!(scope.source_revision, 7);
    assert_eq!(
        serde_json::to_string(&scope.tables)?,
        r#"[{"name":"orders","columns":[{"name":"city","column_type":"varchar(80)"}]}]"#
    );
    let author = permissions::for_user_in(&mut conn, 2).await?;
    assert_eq!(author.databases.len(), 1);
    assert_eq!(author.databases[0].project_id, 1);
    assert!(!author.databases[0].builder_only);
    let suspended: i64 = sqlx::query_scalar(
        "SELECT source_revision FROM field_sources JOIN role_field_scopes USING (project_id)
         WHERE project_id = 2 AND suspended = 1 AND role_id = 11 AND mode = 'all'",
    )
    .fetch_one(&mut *conn)
    .await?;
    assert_eq!(suspended, 9);
    let tag: Vec<u8> = sqlx::query_scalar("SELECT tag FROM field_origins WHERE project_id = 1")
        .fetch_one(&mut *conn)
        .await?;
    assert_eq!(tag, (1..=28).collect::<Vec<u8>>());
    Ok(())
}

async fn check_pins_and_titles(pool: &SqlitePool) -> TestResult<()> {
    let board = locks::of_dashboard(pool, 20).await?;
    assert!(board.public_link && board.schedule);
    assert_eq!(board.sql_databases, [3]);
    assert_eq!(
        board.alert_cards,
        [AlertCard {
            widget_id: 50,
            tab_id: Some(30),
        }]
    );
    let question = locks::of_question(pool, 40).await?;
    assert!(question.public_link && question.alerts);
    let links = public_links::list(pool, Some(20)).await?;
    assert_eq!(links.len(), 1);
    assert_eq!(links[0].dashboard_title, "Branch totals");
    assert_eq!(links[0].filters.0["branch"], ["A"]);
    let report = reports::get(pool, 60).await?;
    assert_eq!(report.dashboard_id, 20);
    assert!(report.paused_at.is_some());
    assert_eq!(report.filters.0["branch"], ["B"]);
    let alert = alerts::get(pool, 61).await?;
    assert_eq!(alert.widget_id, 50);
    assert!(alert.paused_at.is_some());
    assert_eq!(alert.filters.0["branch"], ["C"]);
    assert_eq!(alert.card_title, "Order count");
    let card = widgets::get(pool, 50).await?;
    assert_eq!(card.widget.question.map(|q| q.id), Some(40));
    assert_eq!(
        card.question_filters,
        dashboards::get(pool, 20).await?.filters
    );
    assert_eq!(card.question_filters[0].label, "Branch");
    let heading = widgets::get(pool, 51).await?.widget;
    assert_eq!(heading.body.as_deref(), Some("Order details"));
    assert_eq!(tabs::list(pool, 20).await?[1].name, "Details");
    let labels = schema_labels::list(pool, 1).await?;
    assert_eq!(labels[0].columns[0].label, "Order city");
    let source = questions::get(pool, 41).await?;
    assert_eq!(source.title, "Order lines");
    let builder = source.builder.ok_or("lost builder")?;
    assert_eq!(bi_store::builder::generate_sql(&builder)?, source.sql_query);
    Ok(())
}

const PLACEMENT: &str = r#"
INSERT INTO catalog_models (id, question_id, project_id, revision, definition_json)
VALUES (70, 41, 3, 1, '{"name":"Orders","description":"Order totals","grain":"Order",
    "row_stamp":"orders","fields":[
    {"key":"g","column":"gross","label":"Gross","description":"Gross amount",
     "meaning":"money","unit":"riyal","data_type":"decimal","stamp":"gross"},
    {"key":"r","column":"returns","label":"Returns","description":"Returned amount",
     "meaning":"money","unit":"riyal","data_type":"decimal","stamp":"returns"},
    {"key":"b","column":"branch","label":"Branch","description":"Order branch",
     "meaning":"dimension","data_type":"varchar","stamp":"branch"}]}');
INSERT INTO catalog_metrics (id, model_id, revision, name, formula_json)
    VALUES (71, 70, 1, 'Net', '{"unit":"riyal","gross":"g","returns":"r"}');
INSERT INTO questions_all (id, project_id, title, chart_type, sql_query, visual_config_json)
    VALUES (42, 3, 'Net for A', 'kpi', '', '{"x":null,"y":[]}');
INSERT INTO widgets (id, dashboard_id, question_id) VALUES (52, 21, 42);
INSERT INTO metric_uses (widget_id, metric_id, bindings_json)
    VALUES (52, 71, '{"branch_field":"b","branch_value":"A"}');
"#;

async fn place_and_stop(pool: &SqlitePool) -> TestResult<()> {
    let mut tx = pool.begin().await?;
    sqlx::raw_sql(PLACEMENT).execute(&mut *tx).await?;
    assert!(catalog::metric_use_in(&mut tx, 50).await?.is_none());
    assert_eq!(catalog::metric_in(&mut tx, 71).await?.name, "Net");
    let before = revisions(&mut tx).await?;
    catalog::stop_model_in(&mut tx, 70, 1).await?;
    let after = revisions(&mut tx).await?;
    assert!(after.0 > before.0 && after.2 > before.2);
    assert_eq!(after.1, before.1);
    tx.commit().await?;
    Ok(())
}

async fn check_stopped_reference(pool: &SqlitePool) -> TestResult<()> {
    let card = widgets::get_with_builder(pool, 52).await?.widget;
    assert_eq!(card.title, "Net for A");
    assert!(card.question.is_none() && card.sql_query.is_empty());
    assert!(card.builder.is_none() && card.rows_sql.is_none());

    let mut tx = pool.begin().await?;
    let link = catalog::metric_use_in(&mut tx, 52)
        .await?
        .ok_or("lost metric reference")?;
    assert_eq!(link.metric_id, 71);
    assert_eq!(link.bindings.branch_field.as_deref(), Some("b"));
    assert_eq!(link.bindings.branch_value.as_deref(), Some("A"));
    let model = catalog::model(&mut *tx, 70).await?;
    assert!(!model.active);
    assert!(matches!(
        catalog::metric_in(&mut tx, 71).await,
        Err(StoreError::NotFound)
    ));

    // Reapproving the source alone must not republish its withdrawn metric.
    let restored =
        catalog::save_model_in(&mut tx, 41, 3, model.revision, &model.definition).await?;
    assert!(restored.active);
    assert!(matches!(
        catalog::metric_in(&mut tx, 71).await,
        Err(StoreError::NotFound)
    ));
    for sql in [
        "DELETE FROM metric_uses WHERE widget_id = 52",
        "UPDATE questions_all SET sql_query = 'SELECT 1' WHERE id = 42",
    ] {
        let error = sqlx::query(sql).execute(&mut *tx).await.err().ok_or(sql)?;
        // SQLITE_CONSTRAINT_TRIGGER distinguishes the guard from an unrelated SQL error.
        let constraint = error.as_database_error().and_then(|db| db.code());
        assert_eq!(constraint.as_deref(), Some("1811"), "{sql}");
    }
    tx.commit().await?;

    trash::trash_question(pool, 41).await?;
    trash::purge(pool, trash::Kind::Question, 41).await?;
    let mut conn = pool.acquire().await?;
    assert_eq!(catalog::metric_use_in(&mut conn, 52).await?, Some(link));
    assert!(matches!(
        catalog::metric_in(&mut conn, 71).await,
        Err(StoreError::NotFound)
    ));
    Ok(())
}

#[tokio::test]
async fn moving_a_question_to_another_project_requires_a_new_model() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    sqlx::raw_sql(LEGACY).execute(&pool).await?;
    let project = common::project(&pool, "other").await?.id;
    let mut tx = pool.begin().await?;
    sqlx::raw_sql(PLACEMENT).execute(&mut *tx).await?;
    let link = catalog::metric_use_in(&mut tx, 52).await?;
    assert!(link.is_some());
    let step = serde_json::from_str(r#"{"operation":"sum","field":"g"}"#)?;
    let sum = catalog::create_derived_in(&mut tx, 70, 1, 5, "Gross", &step).await?;
    let mut definition = catalog::model(&mut *tx, 70).await?.definition;
    let before = revisions(&mut tx).await?;
    sqlx::query("UPDATE questions_all SET project_id = ? WHERE id = 41")
        .bind(project)
        .execute(&mut *tx)
        .await?;
    assert!(revisions(&mut tx).await?.2 > before.2);
    assert!(catalog::model_for_question(&mut *tx, 41).await?.is_none());

    // Even identical outputs on the new database cannot inherit the old consumers.
    definition.row_stamp = "other.orders".into();
    let new = catalog::save_model_in(&mut tx, 41, project, 0, &definition).await?;
    assert_ne!(new.id, 70);
    assert_eq!((new.project_id, new.revision), (project, 1));
    assert!(new.active);
    let derived = catalog::derived_for_model(&mut *tx, new.id).await?;
    let metrics = catalog::metrics_for_review_in(&mut tx, new.id).await?;
    assert!(derived.is_empty() && metrics.is_empty());
    let old: (Option<i64>, i64, bool, bool) = sqlx::query_as(
        "SELECT m.question_id, m.project_id, m.active, c.active
         FROM catalog_models m JOIN catalog_metrics c ON c.model_id = m.id
         WHERE m.id = 70 AND c.id = 71",
    )
    .fetch_one(&mut *tx)
    .await?;
    assert_eq!(old, (None, 3, false, false));
    assert_eq!(catalog::derived(&mut *tx, sum.id).await?, sum);
    assert_eq!(catalog::metric_use_in(&mut tx, 52).await?, link);
    assert!(matches!(
        catalog::metric_in(&mut tx, 71).await,
        Err(StoreError::NotFound)
    ));
    tx.commit().await?;
    check_field_access(&pool).await?;
    check_keys(&pool).await
}
