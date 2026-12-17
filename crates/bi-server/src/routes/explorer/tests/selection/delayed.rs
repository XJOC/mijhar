use super::*;
use crate::query::slot::Slots;
use bi_engine::limits::QueryLimiter;
use futures_util::FutureExt;
use std::sync::Arc;
use std::time::Duration;

#[tokio::test]
async fn restored_selection_cannot_resume_rows_or_csv_at_the_result_slot() {
    let (_dir, mut state) = crate::test_support::state().await.unwrap();
    state.slots = Slots::new(1);
    let reader = Reader::new(&state).await;
    for uri in reader.paths("sales_orders", "sort_by=amount&sort_dir=asc") {
        queued(&state, &reader, &uri, || state.slots.take()).await;
    }
}

#[tokio::test]
async fn restored_selection_cannot_resume_rows_or_csv_at_the_engine_slot() {
    let (_dir, mut state) = crate::test_support::state().await.unwrap();
    state.limiter = Arc::new(QueryLimiter::new(1));
    let reader = Reader::new(&state).await;
    for uri in reader.paths("sales_orders", "sort_by=amount&sort_dir=asc") {
        queued(&state, &reader, &uri, || state.limiter.acquire()).await;
    }
}

async fn queued<T, E: std::fmt::Debug, F: Future<Output = Result<T, E>>>(
    state: &AppState,
    reader: &Reader,
    uri: &str,
    take: impl Fn() -> F,
) {
    let mut slot = take().await.unwrap();
    let request = reader.request(state, uri);
    tokio::pin!(request);
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            tokio::select! {
                biased;
                response = &mut request => panic!("skipped queue: {}", response.status()),
                _ = tokio::task::yield_now() => {}
            }
            // FIFO hands the sole permit to a queued request on drop. Keep
            // that future unpolled until both grant changes have committed.
            drop(slot);
            match tokio::task::unconstrained(take()).now_or_never() {
                Some(result) => slot = result.unwrap(),
                None => break,
            }
        }
    })
    .await
    .expect("request never queued");
    let deleted = sqlx::query("DELETE FROM role_projects WHERE role_id=? AND project_id=?")
        .bind(reader.role)
        .bind(reader.project)
        .execute(&state.pool)
        .await
        .unwrap();
    assert_eq!(deleted.rows_affected(), 1);
    grant(state, reader.role, reader.project, SALES).await;
    check_error(request.await, StatusCode::FORBIDDEN, "forbidden").await;
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
    reader.no_visits(state).await;
}
