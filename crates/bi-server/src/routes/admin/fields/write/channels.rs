use super::*;
use bi_store::repos::permissions::content;

// The SQL activation trigger cannot recognize every malformed dependency.
pub(super) async fn stop(conn: &mut SqliteConnection, activation: bool) -> Result<(), AppError> {
    let deps = content::dependencies_in(conn).await?;
    let ids = serde_json::to_string(&deps.dashboards.keys().collect::<Vec<_>>())
        .map_err(|_| AppError::Internal("dashboard ids"))?;
    for statement in [
        "DELETE FROM public_links WHERE dashboard_id IN (SELECT value FROM json_each(?))",
        "UPDATE report_schedules SET paused_at=coalesce(paused_at,datetime('now')),
         next_run_at=NULL,retry_at=NULL,retry_attempt=0,updated_at=datetime('now')
         WHERE dashboard_id IN (SELECT value FROM json_each(?))
         AND (paused_at IS NULL OR next_run_at IS NOT NULL OR retry_at IS NOT NULL OR retry_attempt<>0)",
        "UPDATE alerts SET paused_at=coalesce(paused_at,datetime('now')),
         next_check_at=NULL,retry_at=NULL,retry_attempt=0,updated_at=datetime('now')
         WHERE widget_id IN (SELECT id FROM widgets WHERE dashboard_id IN (SELECT value FROM json_each(?)))
         AND (paused_at IS NULL OR next_check_at IS NOT NULL OR retry_at IS NOT NULL OR retry_attempt<>0)",
    ] {
        sqlx::query(statement)
            .bind(&ids)
            .execute(&mut *conn)
            .await
            .map_err(StoreError::from)?;
    }
    let open: bool = sqlx::query_scalar(
        "WITH blocked(id) AS (SELECT value FROM json_each(?1)
         UNION SELECT dashboard_id FROM field_blocked_channels WHERE ?2)
         SELECT EXISTS(SELECT 1 FROM public_links WHERE dashboard_id IN blocked)
         OR EXISTS(SELECT 1 FROM report_schedules WHERE dashboard_id IN blocked AND
         (paused_at IS NULL OR next_run_at IS NOT NULL OR retry_at IS NOT NULL OR retry_attempt<>0))
         OR EXISTS(SELECT 1 FROM alerts a JOIN widgets w ON w.id=a.widget_id WHERE w.dashboard_id IN blocked AND
         (a.paused_at IS NULL OR a.next_check_at IS NOT NULL OR a.retry_at IS NOT NULL OR a.retry_attempt<>0))",
    )
        .bind(ids).bind(activation).fetch_one(conn).await.map_err(StoreError::from)?;
    check(!open)
}
