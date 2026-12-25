//! One `query_logs` row per run that reached the engine. A cache hit is not a
//! run, so it is not written.

use bi_engine::executor::{Execution, Status};
use bi_store::StoreError;
use bi_store::models::{QuerySource, QueryStatus};
use bi_store::repos::query_logs::{self, NewQueryLog};
use sqlx::SqlitePool;
use tokio::sync::{mpsc, oneshot};

/// Who ran what; the outcome comes from the `Execution`.
#[derive(Debug, Clone, Copy)]
pub struct RunContext {
    /// `None` for a run nobody signed in made, such as a public link's.
    pub user_id: Option<i64>,
    pub project_id: i64,
    pub widget_id: Option<i64>,
    pub source: QuerySource,
}

/// Rows that may wait for the writer. A run waits until its own is written, so
/// more than `MAX_CONCURRENT_QUERIES` wait only when visitors leave meanwhile.
const MAX_WAITING: usize = 64;

/// A run's row, and how its run learns that the write is over.
type Waiting = (NewQueryLog, oneshot::Sender<()>);

/// Writes the rows, one transaction at a time. The cards of a dashboard end
/// almost together and every transaction waits for the disk, so the rows that
/// come in during one go into the next together.
#[derive(Debug, Clone)]
pub struct QueryLog(mpsc::Sender<Waiting>);

impl QueryLog {
    /// Starts the writer on the current runtime, so it must be called from
    /// within one.
    pub fn new(pool: SqlitePool) -> Self {
        let (sender, mut waiting) = mpsc::channel::<Waiting>(MAX_WAITING);
        tokio::spawn(async move {
            let mut rows = Vec::new();
            while waiting.recv_many(&mut rows, MAX_WAITING).await > 0 {
                if let Err(error) = insert(&pool, &rows).await {
                    tracing::warn!(rows = rows.len(), %error, "query logs not written");
                }
                for (_, written) in rows.drain(..) {
                    // Nobody listens when the visitor left before the end.
                    let _ = written.send(());
                }
            }
        });
        Self(sender)
    }

    /// Ends when the row is on the disk. A failed write is logged and
    /// dropped: the user still gets the result.
    pub async fn write(&self, run: RunContext, execution: &Execution) {
        let (written, over) = oneshot::channel();
        let sent = self.0.send((row(run, execution), written)).await;
        if sent.is_err() || over.await.is_err() {
            tracing::warn!(project_id = run.project_id, "query log writer has stopped");
        }
    }
}

async fn insert(pool: &SqlitePool, rows: &[Waiting]) -> Result<(), StoreError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    for (row, _) in rows {
        // One whose card was deleted while it ran is refused. The others stay.
        if let Err(error) = query_logs::insert(&mut *tx, row).await {
            tracing::warn!(project_id = row.project_id, %error, "query log not written");
        }
    }
    tx.commit().await?;
    Ok(())
}

fn row(run: RunContext, execution: &Execution) -> NewQueryLog {
    NewQueryLog {
        user_id: run.user_id,
        project_id: run.project_id,
        widget_id: run.widget_id,
        source: run.source,
        duration_ms: i64::try_from(execution.duration.as_millis()).unwrap_or(i64::MAX),
        row_count: i64::try_from(execution.rows).unwrap_or(i64::MAX),
        status: status(execution.status),
        error_code: execution.error.as_ref().map(|error| error.code()),
    }
}

fn status(status: Status) -> QueryStatus {
    match status {
        Status::Ok => QueryStatus::Ok,
        Status::Truncated => QueryStatus::Truncated,
        Status::Timeout => QueryStatus::Timeout,
        Status::Blocked => QueryStatus::Blocked,
        Status::Error => QueryStatus::Error,
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use bi_store::models::Project;
    use futures_util::FutureExt;

    use super::*;
    use crate::test_support::{self, fixtures};

    fn run(project: &Project, widget_id: Option<i64>) -> RunContext {
        RunContext {
            user_id: None,
            project_id: project.id,
            widget_id,
            source: QuerySource::Dashboard,
        }
    }

    fn finished(rows: u64) -> Execution {
        Execution {
            status: Status::Ok,
            output: None,
            rows,
            duration: Duration::from_millis(5),
            error: None,
        }
    }

    async fn row_counts(pool: &SqlitePool) -> Vec<i64> {
        let logs = fixtures::query_logs(pool).await;
        logs.iter().map(|log| log.row_count).collect()
    }

    #[tokio::test]
    async fn a_row_that_is_refused_leaves_the_others_written() {
        let (_dir, state) = test_support::state().await.unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let (first, refused, last) = (finished(1), finished(2), finished(3));
        let deleted_card = Some(999);
        tokio::join!(
            state.logs.write(run(&project, None), &first),
            state.logs.write(run(&project, deleted_card), &refused),
            state.logs.write(run(&project, None), &last),
        );
        assert_eq!(row_counts(&state.pool).await, [1, 3]);
    }

    #[tokio::test]
    async fn a_visitor_who_leaves_takes_no_row_along() {
        let (_dir, state) = test_support::state().await.unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let (run, left) = (run(&project, None), finished(1));
        // One poll hands the row over; dropping the rest is the visitor leaving.
        assert_eq!(state.logs.write(run, &left).now_or_never(), None);
        state.logs.write(run, &finished(2)).await;
        assert_eq!(row_counts(&state.pool).await, [1, 2]);
    }

    #[tokio::test]
    async fn a_failed_write_does_not_hold_the_result() {
        let (_dir, state) = test_support::state().await.unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        state.pool.close().await;
        let (run, execution) = (run(&project, None), finished(1));
        for _ in 0..2 {
            let writing = state.logs.write(run, &execution);
            tokio::time::timeout(Duration::from_secs(5), writing)
                .await
                .unwrap();
        }
        assert!(!state.logs.0.is_closed(), "the writer stopped");
    }
}
