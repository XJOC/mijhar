use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::FromRequestParts;
use axum::http::Method;
use bi_engine::limits::QueryLimiter;
use bi_store::models::{Project, Role};
use futures_util::FutureExt;
use sqlx::SqlitePool;

use super::{Bound, MetricBindings, run, scope};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::state::AppState;
use crate::test_support::{self, fixtures};

pub(in crate::routes::catalog) async fn unconfigured(pool: &SqlitePool) -> Project {
    let mut project = fixtures::project(pool, "sales", true).await;
    project.env_url_key = None;
    project.db_host = Some("generated".into());
    project.db_port = Some(1);
    project.db_user = Some("reader".into());
    project
}

pub(in crate::routes::catalog) async fn access(state: &AppState, cookie: &str) -> BrowserAccess {
    let request = test_support::api_request(Method::POST, "/", Some(cookie), None);
    BrowserAccess::from_request_parts(&mut request.into_parts().0, state)
        .await
        .unwrap()
}

pub(in crate::routes::catalog) async fn queued(
    limiter: &QueryLimiter,
    mut pending: Pin<&mut impl Future>,
) {
    let mut held = limiter.acquire().await.unwrap();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            assert!(pending.as_mut().now_or_never().is_none());
            // FIFO hands the permit to the queued read. Leave it unpolled
            // until the test has revoked access to the underlying data.
            drop(held);
            match tokio::task::unconstrained(limiter.acquire()).now_or_never() {
                None => return,
                Some(next) => held = next.unwrap(),
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .unwrap();
}

#[tokio::test]
async fn revoking_the_folder_while_a_metric_waits_stops_the_read_before_logging() {
    let (_dir, mut state) = test_support::state().await.unwrap();
    state.limiter = Arc::new(QueryLimiter::new(1));
    let pool = &state.pool;
    let folder = fixtures::folder(pool, "Reports", 0).await;
    let board = fixtures::dashboard(pool, folder.id, "Sales").await;
    let project = unconfigured(pool).await;
    let card = fixtures::widget(pool, board.id, project.id, "Sales", 0).await;
    let (user, cookie) = test_support::signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(pool, user.id, folder.id).await;
    let browser = access(&state, &cookie).await;
    let bound = Bound {
        project,
        sql: "SELECT 1 AS net_sales".into(),
        filters: vec![],
        scope: scope::resolve(&[], &MetricBindings::default(), &[]).unwrap(),
    };
    let values = FilterValues::new();
    let pending = run(&state, &browser, &bound, card.id, &values);
    tokio::pin!(pending);
    queued(&state.limiter, pending.as_mut()).await;
    fixtures::revoke_folder(pool, user.id, folder.id).await;
    assert!(matches!(pending.await, Err(AppError::Forbidden)));
    assert!(fixtures::query_logs(pool).await.is_empty());

    // Control: only a fresh request may reach the unconfigured source.
    fixtures::grant_folder(pool, user.id, folder.id).await;
    let fresh = access(&state, &cookie).await;
    let error = run(&state, &fresh, &bound, card.id, &values)
        .await
        .unwrap_err();
    assert_eq!(error.code(), "source_not_configured");
    let logs = fixtures::query_logs(pool).await;
    assert_eq!(logs.len(), 1);
    assert_eq!(logs[0].widget_id, Some(card.id));
    assert_eq!(logs[0].user_id, Some(user.id));
    assert_eq!(logs[0].error_code.as_deref(), Some(error.code()));
}
