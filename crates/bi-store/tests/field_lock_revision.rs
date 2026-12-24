mod common;

use std::time::Duration;

use bi_store::StoreError;
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::trash::access_revision as revision;
use common::TestResult;
use sqlx::{Executor, SqlitePool};

const SETUP: &str = "
INSERT INTO users(id,email) VALUES(1,'editor@example.test');
INSERT INTO sessions(id,user_id,expires_at) VALUES('editor',1,'2099-01-01');
INSERT INTO folders(id,name) VALUES(1,'Reports');
INSERT INTO dashboards_all(id,folder_id,title) VALUES(1,1,'Original'),(2,1,'Other');
INSERT INTO projects(id,name,slug,db_name,env_url_key) VALUES(1,'A','a','a','A_URL');
INSERT INTO questions_all(id,folder_id,project_id,title,chart_type,sql_query)
 VALUES(1,1,1,'Card','table','SELECT 1');
INSERT INTO widgets(id,dashboard_id,question_id) VALUES(1,1,1),(2,2,1);
";
const MOVE_WIDGET: &str = "UPDATE widgets SET dashboard_id=1 WHERE id=2";
const LINK: &str = "INSERT INTO public_links(dashboard_id,token_hash,created_by)
 VALUES(1,printf('%064d',1),1)";
const REPORT: &str = "INSERT INTO report_schedules(dashboard_id,name,cadence,hour,created_by)
 VALUES(1,'Daily','daily',1,1)";
const ALERT: &str = "INSERT INTO alerts(widget_id,name,op,frequency,created_by)
 VALUES(1,'Rows','rows','hourly',1)";

async fn counters(pool: &SqlitePool) -> TestResult<(i64, i64, i64)> {
    Ok(
        sqlx::query_as(
            "SELECT revision, lock_revision, write_revision FROM field_state WHERE id=1",
        )
        .fetch_one(pool)
        .await?,
    )
}

#[tokio::test]
async fn channel_writes_preserve_delivery_and_overflow_rolls_back_atomically() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    assert_eq!(counters(&pool).await?, (0, 0, 0));
    pool.execute("UPDATE field_state SET revision=9223372036854775806")
        .await?;
    pool.execute(LINK).await?;
    let full = (i64::MAX - 1, 1, i64::MAX);
    assert_eq!(counters(&pool).await?, full);
    assert!(pool.execute("DELETE FROM public_links").await.is_err());
    assert!(
        bi_store::repos::locks::of_dashboard(&pool, 1)
            .await?
            .public_link
    );
    assert!(
        pool.execute("UPDATE field_state SET revision=revision+1")
            .await
            .is_err()
    );
    assert_eq!(counters(&pool).await?, full);
    Ok(())
}

#[tokio::test]
async fn link_committed_while_save_waits_rejects_the_stale_edit() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    let expected = revision(&pool).await?;
    let saved = dashboards::get(&pool, 1).await?;
    let mut publisher = pool.begin_with("BEGIN IMMEDIATE").await?;
    publisher.execute(LINK).await?;
    let edit = DashboardInput {
        title: "Changed".into(),
        description: String::new(),
        filters: vec![],
    };
    let save = edit.update_on(&pool, &saved, 1, expected, |_| true);
    tokio::pin!(save);
    assert!(
        tokio::time::timeout(Duration::from_millis(30), &mut save)
            .await
            .is_err()
    );
    publisher.commit().await?;
    assert!(matches!(save.await, Err(StoreError::Conflict)));
    let title: String = sqlx::query_scalar("SELECT title FROM dashboards_all WHERE id=1")
        .fetch_one(&pool)
        .await?;
    assert_eq!(title, "Original");
    Ok(())
}

#[tokio::test]
async fn each_lock_change_advances_once_but_usage_and_completion_do_not() -> TestResult<()> {
    for protected in [false, true] {
        let (_dir, pool) = common::fresh_db().await?;
        pool.execute(SETUP).await?;
        if protected {
            pool.execute("DELETE FROM sessions;
                INSERT INTO projects(id,name,slug,db_name,env_url_key) VALUES(2,'B','b','b','B_URL');
                INSERT INTO field_sources VALUES(2,1,0)").await?;
        }
        for (change, delta) in [
            (LINK, 1),
            (REPORT, 1),
            (ALERT, 1),
            ("UPDATE public_links SET last_opened_at=datetime('now')", 0),
            (
                "UPDATE report_schedules SET next_run_at='later',retry_attempt=0",
                0,
            ),
            (
                "UPDATE alerts SET state='ok',last_checked_at=datetime('now')",
                0,
            ),
            ("UPDATE public_links SET dashboard_id=dashboard_id", 0),
            (
                "UPDATE report_schedules SET dashboard_id=1,paused_at='now'",
                0,
            ),
            ("UPDATE alerts SET widget_id=1,paused_at='now'", 0),
            ("UPDATE public_links SET dashboard_id=2", 1),
            ("UPDATE report_schedules SET dashboard_id=2", 1),
            ("UPDATE alerts SET widget_id=2", 1),
            ("DELETE FROM public_links", 1),
            (MOVE_WIDGET, 1),
            ("DELETE FROM report_schedules", 1),
            ("DELETE FROM alerts", 1),
        ] {
            let (access, locks, before) = counters(&pool).await?;
            pool.execute(change).await?;
            // Moving the widget itself is a content change under protection.
            let content = i64::from(protected && change == MOVE_WIDGET);
            assert_eq!(
                counters(&pool).await?,
                (access + content, locks + delta - content, before + delta),
                "{change}"
            );
            assert_eq!(revision(&pool).await?, before + delta, "{change}");
        }
    }
    Ok(())
}

#[tokio::test]
async fn activation_revokes_the_link_without_a_second_bump() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute("DELETE FROM sessions").await?;
    pool.execute(LINK).await?;
    assert_eq!(revision(&pool).await?, 0);
    pool.execute("INSERT INTO field_sources VALUES(1,1,0)")
        .await?;
    assert_eq!(revision(&pool).await?, 1);
    assert!(
        !bi_store::repos::locks::of_dashboard(&pool, 1)
            .await?
            .public_link
    );
    Ok(())
}

#[tokio::test]
async fn legacy_public_placement_changes_invalidate_only_the_lock_transitions() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute("DELETE FROM widgets WHERE id=1").await?;
    pool.execute(LINK).await?;
    let before = revision(&pool).await?;
    pool.execute(
        "UPDATE dashboards_all SET title='Edited';
        UPDATE questions_all SET title='Edited';
        UPDATE widgets SET position=2",
    )
    .await?;
    assert_eq!(revision(&pool).await?, before);
    pool.execute("INSERT INTO widgets(id,dashboard_id,question_id) VALUES(3,1,1)")
        .await?;
    assert_eq!(revision(&pool).await?, before + 1);
    pool.execute("DELETE FROM widgets WHERE id=3").await?;
    assert_eq!(revision(&pool).await?, before + 2);
    Ok(())
}

#[tokio::test]
async fn ignored_revision_rolls_back_lock_creation() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute(
        "CREATE TRIGGER skip_revision BEFORE UPDATE ON field_state
        BEGIN SELECT RAISE(IGNORE); END",
    )
    .await?;
    for change in [LINK, REPORT, ALERT] {
        assert!(pool.execute(change).await.is_err());
    }
    assert_eq!(counters(&pool).await?, (0, 0, 0));
    let locks = bi_store::repos::locks::of_dashboard(&pool, 1).await?;
    assert!(!locks.public_link && !locks.schedule && locks.alert_cards.is_empty());
    Ok(())
}
