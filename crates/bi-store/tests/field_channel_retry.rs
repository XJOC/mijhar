mod common;

use bi_store::repos::reports::{self, RunEnd, RunStatus};
use common::TestResult;
use sqlx::Executor;
use sqlx::types::chrono::NaiveDateTime;

const SETUP: &str = "
INSERT INTO projects(id,name,slug,db_name,env_url_key) VALUES(1,'A','a','a','A_URL');
INSERT INTO users(id,email) VALUES(1,'test@example.test');
INSERT INTO folders(id,name) VALUES(1,'Reports');
INSERT INTO dashboards_all(id,folder_id,title) VALUES(1,1,'A');
INSERT INTO questions_all(id,folder_id,project_id,title,chart_type,sql_query)
 VALUES(1,1,1,'Card','table','SELECT 1');
INSERT INTO widgets(id,dashboard_id,question_id) VALUES(1,1,1);
INSERT INTO report_schedules(dashboard_id,name,cadence,hour,weekdays,created_by)
 VALUES(1,'A','daily',1,1,1);
INSERT INTO report_runs(schedule_id,trigger,status) VALUES(1,'schedule','sending');
UPDATE field_state SET revision=7;
";

#[tokio::test]
async fn only_current_active_channels_change_retry() -> TestResult<()> {
    for (change, revision, expected) in [
        ("SELECT 1", Some(7), 1),
        ("SELECT 1", None, 0),
        (
            "UPDATE report_schedules SET paused_at=datetime('now')",
            Some(7),
            0,
        ),
        ("INSERT INTO field_sources VALUES(1,1,0)", Some(7), 0),
        ("UPDATE field_state SET revision=8", Some(7), 0),
        (
            "UPDATE field_state SET revision=8;
          UPDATE report_schedules SET retry_at='2030-01-01 00:00:00',retry_attempt=2",
            Some(7),
            2,
        ),
    ] {
        let (_dir, pool) = common::fresh_db().await?;
        pool.execute(SETUP).await?;
        pool.execute(change).await?;
        let at = NaiveDateTime::parse_from_str("2026-12-17 10:00:00", "%F %T")?;
        let end = RunEnd {
            status: RunStatus::Failed,
            error_code: Some("timeout"),
            failed_widgets: vec![],
            rejected_user_ids: vec![2],
            sent_count: 1,
            recipient_count: 3,
            finished_at: at,
            retry: Some((at, 1)),
        };
        reports::finish_run_at(&pool, 1, &end, revision).await?;
        let result = reports::run(&pool, 1, 1).await?;
        assert_eq!(result.finished_at, Some(at));
        assert_eq!(result.status, RunStatus::Failed);
        assert_eq!((result.sent_count, result.recipient_count), (1, 3));
        assert_eq!(result.rejected_user_ids, [2]);
        let channel = reports::get(&pool, 1).await?;
        assert_eq!(channel.retry_attempt, expected, "{change}");
        let retry = match expected {
            1 => Some(at),
            2 => Some(NaiveDateTime::parse_from_str(
                "2030-01-01 00:00:00",
                "%F %T",
            )?),
            _ => None,
        };
        assert_eq!(channel.retry_at, retry, "{change}");
    }
    Ok(())
}
