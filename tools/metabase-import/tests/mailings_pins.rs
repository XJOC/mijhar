//! A second export can add mail to a dashboard edited locally since the first.

mod common;

use std::fs;
use std::path::Path;
use std::process::Command;

use bi_store::repos::{alerts, dashboards, locks, reports, users};
use common::{TestResult, create_project, stdout};
use serde_json::{Value, json};
use sqlx::SqlitePool;

fn import(dir: &Path, apply: bool) -> TestResult<String> {
    let mut command = Command::new(env!("CARGO_BIN_EXE_metabase-import"));
    command
        .arg("--export")
        .arg(dir)
        .arg("--db")
        .arg(dir.join("mijhar.db"))
        .args(["--map", "2=shop"]);
    if apply {
        command.arg("--apply");
    }
    stdout(command.output())
}

async fn first_import(dir: &Path) -> TestResult<SqlitePool> {
    let pool = prepare(dir).await?;
    import(dir, true)?;
    Ok(pool)
}

/// The export and an empty store that has its destination.
async fn prepare(dir: &Path) -> TestResult<SqlitePool> {
    let pool = bi_store::db::open(&dir.join("mijhar.db")).await?;
    create_project(&pool, "shop").await?;
    users::create_admin(&pool, "admin@example.com", "Admin").await?;
    let from = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/mailings/export");
    fs::create_dir(dir.join("dashboards"))?;
    for file in ["cards.json", "fields.json"] {
        fs::copy(from.join(file), dir.join(file))?;
    }
    let mut sales: Value = serde_json::from_slice(&fs::read(from.join("dashboards/1.json"))?)?;
    sales["parameters"][0]["filteringParameters"] = json!(["p-since"]);
    fs::write(dir.join("dashboards/1.json"), sales.to_string())?;
    // Both dashboards have card 3. An alert for it must stay with the first.
    let other = json!({
        "id": 2, "name": "Independent",
        "dashcards": [
            {"card_id": 3, "row": 0, "size_x": 24, "size_y": 6},
            {"card_id": 5, "row": 6, "size_x": 24, "size_y": 6}
        ]
    });
    fs::write(dir.join("dashboards/2.json"), other.to_string())?;
    Ok(pool)
}

fn add_alerts(dir: &Path) -> TestResult<()> {
    let alerts = [3, 5].map(|id| {
        json!({"id": id, "card_id": id, "condition": "has_result", "send_once": false,
               "channels": [{"type": "email", "recipients": ["admin@example.com"],
                             "unresolved": 0, "schedules": [{"every": "hourly"}]}]})
    });
    fs::write(dir.join("alerts.json"), serde_json::to_vec(&alerts)?)?;
    Ok(())
}

fn add_subscriptions(dir: &Path) -> TestResult<()> {
    let subscriptions = [1, 2].map(|id| {
        json!({"id": id, "dashboard_id": id, "parameters": [],
               "channels": [{"type": "email", "recipients": ["admin@example.com"],
                             "unresolved": 0, "schedules": [{"every": "daily", "hour": 8}]}]})
    });
    fs::write(
        dir.join("subscriptions.json"),
        serde_json::to_vec(&subscriptions)?,
    )?;
    Ok(())
}

async fn board_id(pool: &SqlitePool, title: &str) -> TestResult<i64> {
    Ok(
        sqlx::query_scalar("SELECT id FROM dashboards WHERE title = ?")
            .bind(title)
            .fetch_one(pool)
            .await?,
    )
}

const LINKED: &str = r#"[
    {"name":"region","label":"Region","kind":"text","multiple":false,"allowed_values":[]},
    {"name":"city","label":"City","kind":"text","multiple":false,"allowed_values":[],
     "depends_on":"region"}]"#;

async fn link_sales(pool: &SqlitePool) -> TestResult<i64> {
    let id = board_id(pool, "Sales board").await?;
    sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
        .bind(LINKED)
        .bind(id)
        .execute(pool)
        .await?;
    Ok(id)
}

fn skipped(text: &str) -> TestResult<&str> {
    let (_, skipped) = text.split_once("### لم تُنقل\n").ok_or("no skips section")?;
    Ok(skipped.split("\n##").next().unwrap_or(skipped))
}

#[tokio::test]
async fn a_linked_board_does_not_redirect_an_alert_or_block_the_next_one() -> TestResult<()> {
    let dir = tempfile::tempdir()?;
    let dir = dir.path();
    let pool = first_import(dir).await?;
    let sales = link_sales(&pool).await?;
    add_alerts(dir)?;

    let preview = import(dir, false)?;
    assert!(preview.contains("* تنبيهات ستُنشأ موقوفة: 1\n"), "{preview}");
    assert!(skipped(&preview)?.contains(
        "تنبيه «Late orders» (رقم 3): لا يمكن تثبيت البريد على اللوحة المحلية «Sales board»"
    ));
    assert!(skipped(&preview)?.contains("فلاتر مترابطة"));
    assert_eq!(alerts::count(&pool).await?, 0);

    let applied = import(dir, true)?;
    assert_eq!(skipped(&preview)?, skipped(&applied)?);
    assert!(applied.contains("* تنبيهات أُنشئت موقوفة: 1\n"));
    let again = import(dir, true)?;
    assert!(again.contains("* تنبيهات موجودة من قبل: 1\n"));
    assert!(!locks::of_dashboard(&pool, sales).await?.has_pins());
    let held = alerts::list(&pool, None).await?;
    assert_eq!(held.len(), 1);
    assert_eq!(held[0].dashboard_id, board_id(&pool, "Independent").await?);
    assert_eq!(held[0].card_title, "Lonely");
    assert!(held[0].paused_at.is_some() && held[0].next_check_at.is_none());
    Ok(())
}

#[tokio::test]
async fn a_linked_board_skips_an_empty_subscription_and_keeps_the_next() -> TestResult<()> {
    let dir = tempfile::tempdir()?;
    let dir = dir.path();
    let pool = first_import(dir).await?;
    let sales = link_sales(&pool).await?;
    add_subscriptions(dir)?;

    let preview = import(dir, false)?;
    assert!(
        preview.contains("* تقارير مجدولة ستُنشأ موقوفة: 1\n"),
        "{preview}"
    );
    assert!(skipped(&preview)?.contains("اشتراك «Sales board» (رقم 1): لا يمكن تثبيت البريد"));
    assert_eq!(reports::count(&pool).await?, 0);

    let applied = import(dir, true)?;
    assert_eq!(skipped(&preview)?, skipped(&applied)?);
    assert!(applied.contains("* تقارير مجدولة أُنشئت موقوفة: 1\n"));
    let again = import(dir, true)?;
    assert!(again.contains("* تقارير مجدولة موجودة من قبل: 1\n"));
    assert!(!locks::of_dashboard(&pool, sales).await?.has_pins());
    let local = dashboards::get(&pool, sales).await?;
    assert_eq!(local.filters[1].depends_on.as_deref(), Some("region"));
    let held = reports::list(&pool).await?;
    assert_eq!(held.len(), 1);
    assert_eq!(held[0].dashboard_id, board_id(&pool, "Independent").await?);
    assert!(held[0].paused_at.is_some() && held[0].next_run_at.is_none());
    Ok(())
}

#[tokio::test]
async fn exported_filtering_parameters_alone_do_not_link_local_filters() -> TestResult<()> {
    let dir = tempfile::tempdir()?;
    let pool = first_import(dir.path()).await?;
    let sales = board_id(&pool, "Sales board").await?;
    let board = dashboards::get(&pool, sales).await?;
    assert!(board.filters.iter().any(|f| f.name == "city"));
    assert!(board.filters.iter().all(|f| f.depends_on.is_none()));
    add_subscriptions(dir.path())?;
    let applied = import(dir.path(), true)?;
    assert!(applied.contains("* تقارير مجدولة أُنشئت موقوفة: 2\n"));
    assert!(locks::of_dashboard(&pool, sales).await?.schedule);
    Ok(())
}

const PERIOD: &str = r#"UPDATE questions_all SET visual_config_json = '{
    "x":"day","y":["total"],"period":{"from":"created_from","to":"created_to",
    "time_zone":"UTC","coverage_start":"2024-01-01","coverage_end":"2025-01-01",
    "comparison":"previous"}}' WHERE title = 'Revenue by day'"#;

const WITHDRAWN_METRIC: &str = r#"
    INSERT INTO catalog_models (question_id, project_id, revision, definition_json)
        SELECT id, project_id, 1, '{"fields":[{"key":"day"}]}' FROM questions_all
        WHERE title = 'Revenue by day' AND folder_id IS NOT NULL;
    INSERT INTO catalog_metrics (model_id, revision, name, formula_json)
        SELECT id, 1, 'Total', '{}' FROM catalog_models;
    INSERT INTO questions_all (project_id, title, chart_type, sql_query, visual_config_json)
        SELECT id, 'Local metric', 'kpi', '', '{"y":[]}' FROM projects;
    INSERT INTO widgets (dashboard_id, question_id, position)
        SELECT d.id, q.id, 10 FROM dashboards d, questions_all q
        WHERE d.title = 'Sales board' AND q.title = 'Local metric';
    INSERT INTO metric_uses (widget_id, metric_id, bindings_json)
        SELECT w.id, m.id, '{}' FROM cards w, catalog_metrics m WHERE w.title = 'Local metric';
    UPDATE catalog_metrics SET active = 0;"#;

#[tokio::test]
async fn another_card_can_prevent_both_pins_on_its_board_only() -> TestResult<()> {
    for edit in [None, Some(PERIOD), Some(WITHDRAWN_METRIC)] {
        let dir = tempfile::tempdir()?;
        let dir = dir.path();
        let pool = first_import(dir).await?;
        if let Some(sql) = edit {
            sqlx::raw_sql(sql).execute(&pool).await?;
        } else {
            sqlx::query("UPDATE questions_all SET filters_json = ? WHERE title = 'Revenue by day'")
                .bind(LINKED)
                .execute(&pool)
                .await?;
        }
        if edit == Some(WITHDRAWN_METRIC) {
            let uses: i64 = sqlx::query_scalar("SELECT count(*) FROM metric_uses")
                .fetch_one(&pool)
                .await?;
            assert_eq!(uses, 1);
        }
        add_alerts(dir)?;
        add_subscriptions(dir)?;
        let preview = import(dir, false)?;
        assert_eq!(skipped(&preview)?.matches("لا يمكن تثبيت البريد").count(), 2);
        let applied = import(dir, true)?;
        assert_eq!(skipped(&preview)?, skipped(&applied)?);
        let sales = board_id(&pool, "Sales board").await?;
        assert!(!locks::of_dashboard(&pool, sales).await?.has_pins());
        assert_eq!(alerts::count(&pool).await?, 1);
        assert_eq!(reports::count(&pool).await?, 1);
    }
    Ok(())
}

#[tokio::test]
async fn unreadable_private_filters_are_a_store_error_instead_of_a_skip() -> TestResult<()> {
    let dir = tempfile::tempdir()?;
    let pool = first_import(dir.path()).await?;
    // A private question's filters are read only by the pin check.
    sqlx::raw_sql(
        r#"INSERT INTO questions_all
            (project_id, title, chart_type, sql_query, visual_config_json, filters_json)
            SELECT id, 'Bad filters', 'table', 'SELECT 1', '{"y":[]}', '[{}]' FROM projects;
           INSERT INTO widgets (dashboard_id, question_id, position)
            SELECT d.id, q.id, 10 FROM dashboards d, questions_all q
            WHERE d.title = 'Sales board' AND q.title = 'Bad filters';"#,
    )
    .execute(&pool)
    .await?;
    add_subscriptions(dir.path())?;
    let error = import(dir.path(), false).unwrap_err();
    assert!(error.to_string().contains("database error"), "{error}");
    assert_eq!(reports::count(&pool).await?, 0);
    Ok(())
}

async fn protect(pool: &SqlitePool, slug: &str) -> TestResult<()> {
    sqlx::query(
        "INSERT INTO field_sources (project_id, source_revision)
         SELECT id, 1 FROM projects WHERE slug = ?",
    )
    .bind(slug)
    .execute(pool)
    .await?;
    Ok(())
}

#[tokio::test]
async fn a_board_on_a_protected_source_skips_its_mail_and_keeps_the_next() -> TestResult<()> {
    let dir = tempfile::tempdir()?;
    let dir = dir.path();
    let pool = first_import(dir).await?;
    create_project(&pool, "vault").await?;
    sqlx::raw_sql(
        r#"INSERT INTO questions_all
            (project_id, title, chart_type, sql_query, visual_config_json)
            SELECT id, 'Vault total', 'table', 'SELECT 1', '{"y":[]}'
            FROM projects WHERE slug = 'vault';
           INSERT INTO widgets (dashboard_id, question_id, position)
            SELECT d.id, q.id, 10 FROM dashboards d, questions_all q
            WHERE d.title = 'Sales board' AND q.title = 'Vault total';"#,
    )
    .execute(&pool)
    .await?;
    protect(&pool, "vault").await?;
    add_alerts(dir)?;
    add_subscriptions(dir)?;

    let preview = import(dir, false)?;
    assert!(preview.contains("* تنبيهات ستُنشأ موقوفة: 1\n"), "{preview}");
    assert!(preview.contains("* تقارير مجدولة ستُنشأ موقوفة: 1\n"));
    assert_eq!(skipped(&preview)?.matches(PROTECTED).count(), 2);

    let applied = import(dir, true)?;
    assert_eq!(skipped(&preview)?, skipped(&applied)?);
    let independent = board_id(&pool, "Independent").await?;
    let held = alerts::list(&pool, None).await?;
    assert_eq!(held.len(), 1);
    assert_eq!(held[0].dashboard_id, independent);
    let held = reports::list(&pool).await?;
    assert_eq!(held.len(), 1);
    assert_eq!(held[0].dashboard_id, independent);
    Ok(())
}

#[tokio::test]
async fn new_boards_on_a_protected_source_are_written_without_mail() -> TestResult<()> {
    let dir = tempfile::tempdir()?;
    let dir = dir.path();
    let pool = prepare(dir).await?;
    protect(&pool, "shop").await?;
    add_alerts(dir)?;
    add_subscriptions(dir)?;

    let preview = import(dir, false)?;
    assert!(preview.contains("* تنبيهات ستُنشأ موقوفة: 0\n"), "{preview}");
    assert_eq!(skipped(&preview)?.matches(PROTECTED).count(), 4);

    let applied = import(dir, true)?;
    assert_eq!(skipped(&preview)?, skipped(&applied)?);
    board_id(&pool, "Sales board").await?;
    assert_eq!(alerts::count(&pool).await?, 0);
    assert_eq!(reports::count(&pool).await?, 0);
    Ok(())
}

#[tokio::test]
async fn mail_held_before_a_source_was_protected_is_still_counted_as_there() -> TestResult<()> {
    let dir = tempfile::tempdir()?;
    let dir = dir.path();
    let pool = first_import(dir).await?;
    add_alerts(dir)?;
    add_subscriptions(dir)?;
    import(dir, true)?;
    protect(&pool, "shop").await?;

    let again = import(dir, true)?;
    assert!(again.contains("* تنبيهات موجودة من قبل: 2\n"), "{again}");
    assert!(again.contains("* تقارير مجدولة موجودة من قبل: 2\n"));
    assert!(!skipped(&again)?.contains(PROTECTED));
    Ok(())
}

const PROTECTED: &str = "تعتمد على مصدر محمي بصلاحيات الحقول";
