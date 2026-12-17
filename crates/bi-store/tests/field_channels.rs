mod common;

use common::TestResult;
use sqlx::{Executor, SqlitePool};

const SETUP: &str = r#"
INSERT INTO projects(id,name,slug,db_name,env_url_key) VALUES
 (1,'A','a','a','A_URL'),(2,'B','b','b','B_URL');
INSERT INTO users(id,email) VALUES(1,'test@example.test');
INSERT INTO folders(id,name) VALUES(1,'Reports');
INSERT INTO dashboards_all(id,folder_id,title) VALUES(1,1,'A'),(2,1,'B'),(3,1,'C');
INSERT INTO questions_all(id,folder_id,project_id,title,chart_type,sql_query) VALUES
 (1,1,1,'Shared','table','SELECT 1'),(2,NULL,2,'Private','table','SELECT 2'),
 (3,1,1,'Plain','table','SELECT 3');
INSERT INTO widgets(id,dashboard_id,question_id) VALUES
 (1,1,3),(2,2,3),(3,3,3),(4,1,1),(5,2,1);
INSERT INTO public_links(dashboard_id,token_hash,created_by)
 SELECT id,printf('%064d',id),1 FROM dashboards_all;
INSERT INTO report_schedules(dashboard_id,name,cadence,hour,next_run_at,retry_at,retry_attempt,created_by)
 SELECT id,title,'daily',1,'later','soon',1,1 FROM dashboards_all;
INSERT INTO alerts(widget_id,name,op,frequency,next_check_at,retry_at,retry_attempt,created_by)
 SELECT id,title,'rows','hourly','later','soon',1,1 FROM dashboards_all;
"#;
const PROTECT: &str = "INSERT INTO field_sources VALUES(2,1,0)";
const FILTER: &str = r#"[{"name":"city","label":"City","kind":"text","multiple":false,
 "allowed_values":[],"values_query":{"project_id":2,"sql":"SELECT 2"}}]"#;

async fn check(pool: &SqlitePool, stopped: &[i64]) -> TestResult<()> {
    let rows: Vec<(i64, bool, bool, bool)> = sqlx::query_as(
        "SELECT d.id, l.id IS NULL,
          s.paused_at IS NOT NULL AND s.next_run_at IS NULL AND s.retry_at IS NULL AND s.retry_attempt=0,
          a.paused_at IS NOT NULL AND a.next_check_at IS NULL AND a.retry_at IS NULL AND a.retry_attempt=0
         FROM dashboards_all d JOIN report_schedules s ON s.dashboard_id=d.id
         JOIN alerts a ON a.widget_id=d.id LEFT JOIN public_links l ON l.dashboard_id=d.id ORDER BY d.id"
    )
    .fetch_all(pool)
    .await?;
    assert_eq!(rows.len(), 3);
    for (id, link, report, alert) in rows {
        assert_eq!(
            [link, report, alert],
            [stopped.contains(&id); 3],
            "dashboard {id}"
        );
    }
    Ok(())
}

#[tokio::test]
async fn shared_origin_before_or_after_protection_never_revives() -> TestResult<()> {
    for first in [true, false] {
        let (_dir, pool) = common::fresh_db().await?;
        pool.execute(SETUP).await?;
        let change = "UPDATE questions_all SET project_id=2,trashed_at='then' WHERE id=1";
        let (a, b) = if first {
            (PROTECT, change)
        } else {
            (change, PROTECT)
        };
        pool.execute(a).await?;
        check(&pool, &[]).await?;
        pool.execute(b).await?;
        check(&pool, &[1, 2]).await?;
        pool.execute("UPDATE questions_all SET project_id=1,trashed_at=NULL WHERE id=1")
            .await?;
        check(&pool, &[1, 2]).await?;
    }
    Ok(())
}

#[tokio::test]
async fn secondary_filters_and_corrupt_dependencies() -> TestResult<()> {
    for value in [FILTER, "{", r#"["broken"]"#, "[{}]"] {
        let (_dir, pool) = common::fresh_db().await?;
        pool.execute(SETUP).await?;
        sqlx::query("UPDATE dashboards_all SET filters_json=? WHERE id=3")
            .bind(value)
            .execute(&pool)
            .await?;
        check(&pool, &[]).await?;
        pool.execute(PROTECT).await?;
        check(&pool, &[3]).await?;
        sqlx::query("UPDATE questions_all SET filters_json=? WHERE id=1")
            .bind(value)
            .execute(&pool)
            .await?;
        pool.execute("UPDATE questions_all SET filters_json='[]'; UPDATE dashboards_all SET filters_json='[]'").await?;
        check(&pool, &[1, 2, 3]).await?;
    }
    Ok(())
}

#[tokio::test]
async fn inserting_and_moving_a_private_card_stops_each_destination() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute(PROTECT).await?;
    pool.execute("INSERT INTO widgets(id,dashboard_id,question_id) VALUES(6,1,2)")
        .await?;
    check(&pool, &[1]).await?;
    pool.execute("UPDATE widgets SET dashboard_id=2 WHERE id=6; DELETE FROM widgets WHERE id=6")
        .await?;
    check(&pool, &[1, 2]).await?;
    Ok(())
}

#[tokio::test]
async fn pause_failure_rolls_back_activation() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute(
        "UPDATE questions_all SET project_id=2 WHERE id=1;
        CREATE TRIGGER fail_pause BEFORE UPDATE ON alerts BEGIN SELECT RAISE(ABORT,'blocked'); END",
    )
    .await?;
    assert!(pool.execute(PROTECT).await.is_err());
    check(&pool, &[]).await?;
    let state: (i64, i64) =
        sqlx::query_as("SELECT revision,(SELECT count(*) FROM field_sources) FROM field_state")
            .fetch_one(&pool)
            .await?;
    assert_eq!(state, (0, 0));
    Ok(())
}

#[tokio::test]
async fn ignored_revision_cannot_commit_a_protected_filter() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute(PROTECT).await?;
    pool.execute(
        "CREATE TRIGGER skip_revision BEFORE UPDATE ON field_state BEGIN SELECT RAISE(IGNORE); END",
    )
    .await?;
    let result = sqlx::query("UPDATE dashboards_all SET filters_json=? WHERE id=1")
        .bind(FILTER)
        .execute(&pool)
        .await;
    assert!(result.is_err());
    check(&pool, &[]).await?;
    let filters: String = sqlx::query_scalar("SELECT filters_json FROM dashboards_all WHERE id=1")
        .fetch_one(&pool)
        .await?;
    assert_eq!(filters, "[]");
    Ok(())
}

#[tokio::test]
async fn dashboard_filter_added_then_removed_keeps_channels_stopped() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute(PROTECT).await?;
    sqlx::query("UPDATE dashboards_all SET filters_json=? WHERE id=1")
        .bind(FILTER)
        .execute(&pool)
        .await?;
    pool.execute("UPDATE dashboards_all SET filters_json='[]' WHERE id=1")
        .await?;
    check(&pool, &[1]).await?;
    Ok(())
}
