mod common;

use std::collections::{BTreeMap, BTreeSet};

use bi_store::repos::permissions::content::{dependencies, dependencies_in};
use common::TestResult;
use sqlx::Executor;

const SETUP: &str = "
INSERT INTO projects (id, name, slug, env_url_key, db_name) VALUES
    (1, 'Legacy', 'legacy', 'LEGACY_URL', 'legacy'),
    (2, 'Orders', 'orders', 'ORDERS_URL', 'orders'),
    (3, 'Cities', 'cities', 'CITIES_URL', 'cities');
INSERT INTO folders (id, name) VALUES (1, 'Reports');
INSERT INTO dashboards_all (id, folder_id, title) VALUES
    (1, 1, 'First'), (2, 1, 'Second'), (3, 1, 'Text'), (4, 1, 'Filter');
INSERT INTO dashboard_tabs (id, dashboard_id, name) VALUES
    (1, 1, 'Overview'), (2, 1, 'Details');
INSERT INTO questions_all (id, folder_id, project_id, title, chart_type, sql_query, rows_sql)
VALUES (1, 1, 1, 'Shared', 'table', 'SELECT 1', NULL),
       (2, NULL, 2, 'Private', 'table', 'SELECT 2', 'SELECT 22'),
       (3, 1, 1, 'Plain', 'table', 'SELECT 3', NULL);
INSERT INTO widgets (dashboard_id, tab_id, question_id) VALUES
    (1, 1, 3), (1, 2, 2), (1, 2, 1), (2, NULL, 1);
INSERT INTO widgets (dashboard_id, text_kind, body) VALUES (3, 'text', 'Note');
UPDATE questions_all SET trashed_at = datetime('now') WHERE id = 1;
UPDATE dashboards_all SET trashed_at = datetime('now') WHERE id = 2;
";

const PROTECT: &str = "
INSERT INTO field_sources (project_id, source_revision, suspended) VALUES (2, 1, 1), (3, 1, 0);
";

const FILTER: &str = r#"[{"name":"city","label":"City","kind":"text","multiple":false,
    "allowed_values":[],"values_query":{"project_id":3,"sql":"SELECT 3"}}]"#;

#[tokio::test]
async fn includes_private_details_shared_filters_trash_and_all_tabs() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute(PROTECT).await?;
    sqlx::query("UPDATE questions_all SET filters_json = ? WHERE id = 1")
        .bind(FILTER)
        .execute(&pool)
        .await?;
    sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = 4")
        .bind(FILTER)
        .execute(&pool)
        .await?;

    let deps = dependencies(&pool).await?;
    assert_eq!(
        deps.questions,
        BTreeMap::from([(1, BTreeSet::from([3])), (2, BTreeSet::from([2]))])
    );
    assert_eq!(
        deps.dashboards,
        BTreeMap::from([
            (1, BTreeSet::from([2, 3])),
            (2, BTreeSet::from([3])),
            (4, BTreeSet::from([3]))
        ])
    );
    Ok(())
}

#[tokio::test]
async fn unknown_dominates_known_sources_only_when_protection_exists() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute(
        "UPDATE questions_all SET filters_json = '{' WHERE id = 1;
         UPDATE dashboards_all SET filters_json = '[{}]' WHERE id = 4;
         INSERT INTO dashboards_all (id, folder_id, title) VALUES (5, 1, 'Missing')",
    )
    .await?;
    sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = 5")
        .bind(FILTER.replace("project_id\":3", "project_id\":999"))
        .execute(&pool)
        .await?;
    let legacy = dependencies(&pool).await?;
    assert!(legacy.questions.is_empty() && legacy.dashboards.is_empty());

    let mut tx = pool.begin().await?;
    tx.execute(PROTECT).await?;
    let deps = dependencies_in(&mut tx).await?;
    assert!(deps.questions[&1].is_empty());
    assert_eq!(
        deps.dashboards,
        BTreeMap::from([
            (1, BTreeSet::new()),
            (2, BTreeSet::new()),
            (4, BTreeSet::new()),
            (5, BTreeSet::new())
        ])
    );
    tx.rollback().await?;
    assert!(dependencies(&pool).await?.dashboards.is_empty());
    Ok(())
}

#[tokio::test]
async fn follows_every_placement_across_batches_and_detects_missing_sources() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute(PROTECT).await?;
    pool.execute(
        "WITH RECURSIVE ids(n) AS (VALUES(5) UNION ALL SELECT n+1 FROM ids WHERE n<600)
                  INSERT INTO dashboards_all (id, folder_id, title) SELECT n, 1, 'Copy' FROM ids;
                  UPDATE questions_all SET project_id = 2 WHERE id = 1;
                  INSERT INTO widgets (dashboard_id, question_id)
                  SELECT id, 1 FROM dashboards_all WHERE id >= 5",
    )
    .await?;
    let deps = dependencies(&pool).await?;
    assert_eq!(deps.dashboards.len(), 598);
    assert_eq!(deps.dashboards[&600], BTreeSet::from([2]));

    sqlx::query("UPDATE questions_all SET filters_json = ? WHERE id = 1")
        .bind(FILTER.replace("project_id\":3", "project_id\":999"))
        .execute(&pool)
        .await?;
    let deps = dependencies(&pool).await?;
    assert!(deps.questions[&1].is_empty());
    assert!(deps.dashboards[&600].is_empty());
    Ok(())
}
