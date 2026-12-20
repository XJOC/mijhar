use std::convert::Infallible;
use std::future::ready;
use std::time::Instant;

use tokio::sync::SemaphorePermit;

use super::{Execution, Query, Sink, deadline, finish};
use crate::drill::{self, RowsBy};
use crate::limits::{Output, QueryLimiter};
use crate::source::{ProjectSource, Sources};
use crate::template::{self, Rendered};
use crate::{EngineError, guard};

/// Poll the caller's check once a slot is held, before looking up the pool.
/// Only a denied check returns `Err`: all engine outcomes, including guard
/// refusals, still produce an execution for the caller's query log.
pub async fn execute_checked<E>(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
    query: &Query<'_>,
    check: impl Future<Output = Result<(), E>>,
) -> Result<Execution, E> {
    let sink = Sink::Buffer(query.format);
    run_checked(sources, limiter, project, query, None, sink, check).await
}

pub(super) async fn run(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
    query: &Query<'_>,
    by: Option<&RowsBy<'_>>,
    sink: Sink<'_>,
) -> Execution {
    let check = ready(Ok::<(), Infallible>(()));
    let Ok(execution) = run_checked(sources, limiter, project, query, by, sink, check).await;
    execution
}

async fn run_checked<E>(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
    query: &Query<'_>,
    by: Option<&RowsBy<'_>>,
    sink: Sink<'_>,
    check: impl Future<Output = Result<(), E>>,
) -> Result<Execution, E> {
    let started = Instant::now();
    let result = match prepare(limiter, project, query, by).await {
        Ok((rendered, _slot)) => {
            check.await?;
            read(sources, project, &rendered, sink).await
        }
        Err(error) => Err(error),
    };
    Ok(finish(project, started, result))
}

async fn prepare<'a>(
    limiter: &'a QueryLimiter,
    project: &ProjectSource,
    query: &Query<'_>,
    by: Option<&RowsBy<'_>>,
) -> Result<(Rendered, SemaphorePermit<'a>), EngineError> {
    let mut rendered = template::render_for(query.sql, query.vars, project.kind)?;
    if let Some(by) = by {
        rendered = drill::wrap(rendered, by, project.kind)?;
    }
    guard::check_for(&rendered.sql, &project.db_name, project.kind)?;
    Ok((rendered, limiter.acquire().await?))
}

async fn read(
    sources: &Sources,
    project: &ProjectSource,
    rendered: &Rendered,
    sink: Sink<'_>,
) -> Result<Output, EngineError> {
    let pool = sources.pool(project)?;
    let fetched = pool
        .read(rendered, project.limits, sink, None, deadline(project))
        .await?;
    Ok(fetched.output)
}

#[cfg(test)]
mod tests {
    use std::cell::Cell;
    use std::future::ready;
    use std::time::Duration;

    use futures_util::FutureExt;

    use super::super::{Format, Query, Status};
    use super::execute_checked;
    use crate::EngineError;
    use crate::limits::{Limits, QueryLimiter};
    use crate::source::{Connection, ProjectSource, SourceKind, Sources};

    fn project() -> ProjectSource {
        ProjectSource {
            id: 1,
            kind: SourceKind::MySql,
            connection: Connection::Fields {
                host: "generated".into(),
                port: 1,
                user: "reader".into(),
                password: None,
            },
            db_name: "orders".into(),
            max_connections: 1,
            limits: Limits {
                max_rows: 1,
                max_bytes: 1024,
            },
            query_timeout: Duration::from_secs(1),
        }
    }

    fn query(sql: &str) -> Query<'_> {
        Query {
            sql,
            vars: &[],
            format: Format::Json,
        }
    }

    #[tokio::test]
    async fn revocation_while_queued_prevents_even_opening_the_source() {
        let limiter = QueryLimiter::new(1);
        let held = limiter.acquire().await.unwrap();
        let sources = Sources::new();
        let project = project();
        let query = query("SELECT 1");
        let allowed = Cell::new(true);
        let checked = Cell::new(false);
        let check = async {
            checked.set(true);
            assert!(limiter.acquire().now_or_never().is_none());
            allowed.get().then_some(()).ok_or("revoked")
        };
        let pending = execute_checked(&sources, &limiter, &project, &query, check);
        tokio::pin!(pending);
        assert!(pending.as_mut().now_or_never().is_none());
        assert!(!checked.get());
        allowed.set(false);
        drop(held);
        assert!(matches!(pending.await, Err("revoked")));
        assert!(checked.get());
        assert!(limiter.acquire().now_or_never().unwrap().is_ok());
    }

    #[tokio::test]
    async fn cancellation_during_the_check_releases_the_slot() {
        let limiter = QueryLimiter::new(1);
        let sources = Sources::new();
        let project = project();
        let query = query("SELECT 1");
        {
            let check = std::future::pending::<Result<(), ()>>();
            let running = execute_checked(&sources, &limiter, &project, &query, check);
            tokio::pin!(running);
            assert!(running.as_mut().now_or_never().is_none());
            assert!(limiter.acquire().now_or_never().is_none());
        }
        assert!(limiter.acquire().now_or_never().unwrap().is_ok());
    }

    #[tokio::test]
    async fn guard_and_source_errors_still_produce_executions() {
        let sources = Sources::new();
        let limiter = QueryLimiter::new(1);
        let project = project();
        let write = query("DELETE FROM orders");
        let blocked = execute_checked(&sources, &limiter, &project, &write, ready(Err(())))
            .await
            .unwrap();
        assert_eq!(blocked.status, Status::Blocked);
        assert_eq!(blocked.error, Some(EngineError::SqlNotSelect));
        let read = query("SELECT 1");
        let approved = ready(Ok::<_, ()>(()));
        let failed = execute_checked(&sources, &limiter, &project, &read, approved)
            .await
            .unwrap();
        assert_eq!(failed.status, Status::Error);
        assert_eq!(failed.error, Some(EngineError::SourceNotConfigured));
    }
}
