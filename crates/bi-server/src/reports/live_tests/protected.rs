use super::{DUE, config, send_now};
use crate::error::AppError;
use crate::reports::{begin, execute, load};
use crate::schedule::tick;
use crate::test_support::fixtures;
use crate::test_support::reports::{Db, World, at, world_with};
use crate::test_support::smtp::{Behaviour, FakeSmtp};
use bi_store::models::ChartType;
use bi_store::repos::reports::{self, Report, RunStatus, RunTrigger};

const RETRY: &str = "2026-12-13 08:10:30";
const NEXT: &str = "2026-12-20 08:00:00";

async fn pending_retry() -> (World, Report, i64) {
    let busy = Behaviour {
        busy: true,
        ..Behaviour::default()
    };
    let mut w = world_with(Db::Live, 1, busy).await;
    let pool = &w.state.pool;
    let source = fixtures::project(pool, "restricted", true).await.id;
    sqlx::query("INSERT INTO field_sources(project_id, source_revision) VALUES (?, 1)")
        .bind(source)
        .execute(pool)
        .await
        .unwrap();
    let board = w.dashboard(vec![]).await.id;
    w.card(
        board,
        ChartType::Kpi,
        "Orders",
        "SELECT COUNT(*) AS total FROM numbers",
        config(None, &["total"]),
    )
    .await;
    let report = w.report(board, DUE, |_| {}).await;
    tick(&w.state, at("2026-12-13 08:00:30")).await;
    let first = &w.runs(report.id).await[0];
    assert_eq!(first.error_code.as_deref(), Some("smtp_unavailable"));
    assert!(w.smtp.connections() > 0);
    assert!(w.mail().is_empty());

    // Prove the recovered inbox accepts this report from the warm cache.
    w.smtp = FakeSmtp::start(Behaviour::default()).await.unwrap();
    let mut settings = w.state.config.as_ref().clone();
    settings.mail = Some(w.smtp.config());
    w.state.config = std::sync::Arc::new(settings);
    let pending = w.get(report.id).await;
    let control = send_now(&w, &pending, "2026-12-13 08:00:40").await;
    assert_eq!(control.status, RunStatus::Sent);
    assert_eq!(w.mail().len(), 1);
    assert_eq!(fixtures::query_logs(pool).await.len(), 1);
    let pending = w.get(report.id).await;
    assert_eq!(
        (pending.retry_at, pending.retry_attempt),
        (Some(at(RETRY)), 1)
    );
    assert_eq!(pending.next_run_at, Some(at(NEXT)));
    (w, pending, source)
}

async fn set_dependency(w: &World, board: i64, source: Option<i64>) {
    let filters = source.map(|id| fixtures::values_filter("city", id, "SELECT 2"));
    let result = sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
        .bind(serde_json::to_string(filters.as_slice()).unwrap())
        .bind(board)
        .execute(&w.state.pool)
        .await
        .unwrap();
    assert_eq!(result.rows_affected(), 1);
}

async fn finish_queued(w: &World, report: &Report, run: i64) {
    let turn = w.state.mail_turn.take().await.unwrap();
    let mail = w.state.config.mail.as_ref().unwrap();
    execute(
        &w.state,
        mail,
        &turn,
        report,
        (run, RunTrigger::Retry),
        at(RETRY),
    )
    .await
    .unwrap();
    let saved = reports::run(&w.state.pool, report.id, run).await.unwrap();
    assert_eq!(
        (saved.trigger, saved.status),
        (RunTrigger::Retry, RunStatus::Failed)
    );
    assert_eq!(saved.error_code.as_deref(), Some("forbidden"));
    assert!(saved.finished_at.is_some());
    assert!(saved.failed_widgets.is_empty());
    assert_eq!((saved.recipient_count, saved.sent_count), (0, 0));
}

#[tokio::test]
async fn protected_filter_cancels_due_and_already_claimed_retries_without_read_or_smtp() {
    for claimed in [false, true] {
        let (w, pending, source) = pending_retry().await;
        let pool = &w.state.pool;
        let id = pending.id;
        let board = pending.dashboard_id;
        let connections = w.smtp.connections();
        let messages = w.mail();
        let queued = if claimed {
            assert!(reports::claim(pool, id, at(RETRY), at(NEXT)).await.unwrap());
            let report = w.get(id).await;
            let run = begin(&w.state, &report, RunTrigger::Retry, at(RETRY))
                .await
                .unwrap();
            Some((report, run))
        } else {
            None
        };

        set_dependency(&w, board, Some(source)).await;
        let stopped = w.get(id).await;
        assert!(stopped.paused_at.is_some());
        assert_eq!(
            (stopped.next_run_at, stopped.retry_at, stopped.retry_attempt),
            (None, None, 0)
        );
        assert!(matches!(
            load(pool, board, &[]).await,
            Err(AppError::Forbidden)
        ));
        assert!(matches!(
            begin(&w.state, &stopped, RunTrigger::Manual, at(RETRY)).await,
            Err(AppError::Forbidden)
        ));
        if let Some((report, run)) = queued {
            finish_queued(&w, &report, run).await;
        }
        tick(&w.state, at(RETRY)).await;
        set_dependency(&w, board, None).await;
        assert!(load(pool, board, &[]).await.is_ok());
        tick(&w.state, at("2026-12-13 08:20:30")).await;
        tick(&w.state, at(NEXT)).await;

        assert_eq!(w.get(id).await, stopped);
        assert_eq!(w.runs(id).await.len(), 2 + usize::from(claimed));
        assert_eq!(fixtures::query_logs(pool).await.len(), 1);
        assert_eq!(w.smtp.connections(), connections);
        assert_eq!(w.mail(), messages);
    }
}
