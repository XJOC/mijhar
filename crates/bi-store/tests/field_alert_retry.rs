mod common;

use bi_store::repos::alerts::{self, CheckRecord, EventKind, NewEvent, State};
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
INSERT INTO alerts(widget_id,name,op,frequency,created_by)
 VALUES(1,'A','rows','hourly',1);
UPDATE field_state SET revision=7;
";

fn failed_check(at: NaiveDateTime) -> CheckRecord {
    CheckRecord {
        state: State::Failed,
        state_changed: true,
        checked_at: at,
        value: None,
        error_code: Some("timeout"),
        sent_at: Some(at),
        retry: Some((at, 1)),
        events: vec![NewEvent {
            kind: EventKind::Failed,
            value: None,
            error_code: Some("timeout"),
            manual: false,
            sent_count: 1,
            recipient_count: 3,
            rejected_user_ids: vec![2],
        }],
    }
}

#[tokio::test]
async fn only_current_active_channels_change_retry() -> TestResult<()> {
    for (change, expected) in [
        ("SELECT 1", 1),
        ("UPDATE alerts SET paused_at=datetime('now')", 0),
        ("INSERT INTO field_sources VALUES(1,1,0)", 0),
        ("UPDATE field_state SET revision=8", 0),
        (
            "UPDATE field_state SET revision=8;
          UPDATE alerts SET retry_at='2030-01-01 00:00:00',retry_attempt=2",
            2,
        ),
    ] {
        let (_dir, pool) = common::fresh_db().await?;
        pool.execute(SETUP).await?;
        pool.execute(change).await?;
        let at = NaiveDateTime::parse_from_str("2026-12-17 10:00:00", "%F %T")?;
        let check = failed_check(at);
        alerts::record_at(&pool, 1, &check, 7).await?;
        let events = alerts::events(&pool, 1, 2).await?;
        assert_eq!(events.len(), 1);
        let result = &events[0];
        assert_eq!(result.created_at, at);
        assert_eq!((result.sent_count, result.recipient_count), (1, 3));
        assert_eq!(result.rejected_user_ids, [2]);
        let channel = alerts::get(&pool, 1).await?;
        assert_eq!(channel.last_checked_at, Some(at));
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
