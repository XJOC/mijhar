use super::*;

// The proposed source and malformed placements are covered by Dependencies.
// Activation also sweeps existing SQL blocks and SQL-only filter failures.
const CHANNELS: &str = "
WITH channels(kind,id,title,board,stop,data) AS (
 SELECT 'link',l.id,d.title,l.dashboard_id,1,
 json_array(l.id,l.dashboard_id,l.token_hash,l.filters_json,l.created_by,l.created_at,l.last_opened_at)
 FROM public_links l JOIN dashboards_all d ON d.id=l.dashboard_id
 UNION ALL
 SELECT 'schedule',id,name,dashboard_id,
 paused_at IS NULL OR next_run_at IS NOT NULL OR retry_at IS NOT NULL OR retry_attempt<>0,
 json_array(id,dashboard_id,name,cadence,weekdays,month_day,hour,filters_json,hidden_widgets_json,
 paused_at,next_run_at,retry_at,retry_attempt,created_by,created_at,updated_at)
 FROM report_schedules
 UNION ALL
 SELECT 'alert',a.id,a.name,w.dashboard_id,
 a.paused_at IS NULL OR a.next_check_at IS NOT NULL OR a.retry_at IS NOT NULL OR a.retry_attempt<>0,
 json_array(a.id,w.dashboard_id,a.widget_id,a.name,a.value_json,a.op,a.limit_text,a.filters_json,
 a.frequency,a.hour,a.repeat,a.state,a.state_since,a.last_value_text,a.last_checked_at,
 a.last_error_code,a.last_sent_at,a.paused_at,a.next_check_at,a.retry_at,a.retry_attempt,
 a.created_by,a.created_at,a.updated_at)
 FROM alerts a JOIN widgets w ON w.id=a.widget_id
), blocked AS (
 SELECT dashboard_id FROM field_blocked_channels WHERE ?1
 UNION SELECT owner_id FROM field_blocked_filters WHERE ?1 AND kind='dashboard'
 UNION SELECT w.dashboard_id FROM widgets w JOIN field_blocked_filters f
 ON f.owner_id=w.question_id WHERE ?1 AND f.kind='question'
)
SELECT kind,id,title,board,stop,data,board IN blocked FROM channels ORDER BY kind,id";

const RECIPIENTS: &str = "
SELECT kind,id,json_array(id,user_id,left_at) FROM (
 SELECT 'schedule' kind,schedule_id id,user_id,left_at FROM report_recipients
 UNION ALL SELECT 'alert',alert_id,user_id,left_at FROM alert_recipients
) ORDER BY kind,id,user_id";

pub(super) async fn append(
    conn: &mut SqliteConnection,
    activation: bool,
    deps: &Dependencies,
    items: &mut Vec<ImpactItem>,
    hash: &mut Sha256,
) -> Result<(), AppError> {
    let mut affected = std::collections::BTreeSet::new();
    let mut rows = sqlx::query_as::<_, (String, i64, String, i64, bool, String, bool)>(CHANNELS)
        .bind(activation)
        .fetch(&mut *conn);
    while let Some((kind, id, title, board, stop, data, blocked)) =
        rows.try_next().await.map_err(StoreError::from)?
    {
        if !blocked && !deps.dashboards.contains_key(&board) {
            continue;
        }
        record(hash, &kind, &data)?;
        let effect = match (kind.as_str(), stop) {
            ("link", _) => "revoke",
            (_, true) => "stop",
            _ => "keep",
        };
        push(items, &kind, id, title, None, effect, 1)?;
        if kind != "link" {
            affected.insert((kind, id));
        }
    }
    drop(rows);
    if !affected.is_empty() {
        let mut rows = sqlx::query_as::<_, (String, i64, String)>(RECIPIENTS).fetch(conn);
        while let Some((kind, id, data)) = rows.try_next().await.map_err(StoreError::from)? {
            if let Some((channel_kind, _)) = affected.get(&(kind, id)) {
                record(hash, "recipient", channel_kind)?;
                record(hash, "membership", &data)?;
            }
        }
    }
    Ok(())
}
