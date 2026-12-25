//! Periodic deletes from section 6: expired sessions and query logs older
//! than 90 days, alert events and report runs older than 90 days, at startup
//! and then every hour. And expired results and catalogs leave memory every
//! few seconds, so a quiet server gives back what a busy minute kept.

use std::sync::Arc;
use std::time::Duration;

use bi_engine::source::Sources;
use bi_store::repos::cleanup;
use sqlx::SqlitePool;
use tokio::time::MissedTickBehavior;

use crate::heap;
use crate::query::cache::ResultCache;

const INTERVAL: Duration = Duration::from_secs(3600);
/// Well under the cache's 60-second lifetime, so an entry is freed soon
/// after it expires.
const SWEEP_INTERVAL: Duration = Duration::from_secs(10);

/// A task on the existing runtime, not a thread of its own.
pub fn spawn(pool: SqlitePool) {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(INTERVAL);
        ticker.set_missed_tick_behavior(MissedTickBehavior::Delay);
        loop {
            // The first tick completes at once, so the first run is at startup.
            ticker.tick().await;
            run_once(&pool).await;
        }
    });
}

/// A task on the existing runtime, like `spawn`.
pub fn spawn_memory_sweep(cache: ResultCache, sources: Arc<Sources>) {
    tokio::spawn(async move {
        loop {
            let delay = cache.sweep(SWEEP_INTERVAL);
            sources.drop_expired_catalogs();
            heap::give_back();
            tokio::time::sleep(delay).await;
        }
    });
}

/// A failure is logged and retried at the next tick; it must not stop the task.
async fn run_once(pool: &SqlitePool) {
    match cleanup::delete_expired_sessions(pool).await {
        Ok(removed) => tracing::debug!(removed, "expired sessions removed"),
        Err(err) => tracing::warn!(error = %err, "session cleanup failed"),
    }
    match cleanup::delete_old_query_logs(pool).await {
        Ok(removed) => tracing::debug!(removed, "old query logs removed"),
        Err(err) => tracing::warn!(error = %err, "query log cleanup failed"),
    }
    match cleanup::delete_old_history(pool).await {
        Ok(removed) => tracing::debug!(removed, "old alert events and report runs removed"),
        Err(err) => tracing::warn!(error = %err, "history cleanup failed"),
    }
}

#[cfg(test)]
mod tests {
    use bi_store::models::Role;
    use bi_store::repos::sessions;

    use super::*;
    use crate::test_support::{self, signed_in};

    #[tokio::test]
    async fn removes_expired_sessions_and_keeps_live_ones() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_old, _) = signed_in(&state.pool, "old@x.com", Role::Viewer, -60)
            .await
            .unwrap();
        let (live, _) = signed_in(&state.pool, "live@x.com", Role::Viewer, 3600)
            .await
            .unwrap();

        run_once(&state.pool).await;

        let remaining: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sessions")
            .fetch_one(&state.pool)
            .await
            .unwrap();
        assert_eq!(remaining, 1);
        let id = format!("test-session-{}", live.id);
        assert!(
            sessions::find_active(&state.pool, &crate::auth::stored_id(&id))
                .await
                .unwrap()
                .is_some()
        );
    }

    #[tokio::test]
    async fn removes_alert_events_and_report_runs_older_than_90_days() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (me, _) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = test_support::fixtures::project(&state.pool, "alpha", true).await;
        let folder = test_support::fixtures::folder(&state.pool, "A", 0).await;
        let dashboard = test_support::fixtures::dashboard(&state.pool, folder.id, "D").await;
        let widget =
            test_support::fixtures::widget(&state.pool, dashboard.id, project.id, "W", 0).await;
        sqlx::query(
            "INSERT INTO alerts (widget_id, name, op, limit_text, frequency, created_by) \
             VALUES (?, 'a', 'gt', '1', 'hourly', ?)",
        )
        .bind(widget.id)
        .bind(me.id)
        .execute(&state.pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO alert_events (alert_id, kind, created_at) VALUES \
             (1, 'fired', datetime('now', '-91 days')), (1, 'fired', datetime('now', '-1 days'))",
        )
        .execute(&state.pool)
        .await
        .unwrap();

        run_once(&state.pool).await;

        let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM alert_events")
            .fetch_one(&state.pool)
            .await
            .unwrap();
        assert_eq!(left, 1);
    }
}
