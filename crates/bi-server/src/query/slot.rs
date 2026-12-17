//! Result slots. A run's output stays in memory until its response body is
//! sent, so the cap on queries at once (section 7, item 4) only bounds memory
//! if the slot lasts as long as the body, not only as long as the read. The
//! engine's own limiter is released when the read ends; this one is held by
//! the body and released after its last chunk, or when the client goes away
//! and the body is dropped.

use std::sync::Arc;
use std::task::{Poll, ready};

use axum::body::Body;
use axum::response::Response;
use bi_engine::EngineError;
use futures_util::StreamExt;
use tokio::sync::{OwnedSemaphorePermit, Semaphore};

use crate::error::AppError;

/// Server-wide cap on run results held in memory, `MAX_CONCURRENT_QUERIES`
/// of them. A cache hit takes none: its chunks are shared with the cache.
#[derive(Debug, Clone)]
pub struct Slots(Arc<Semaphore>);

/// One result's place in memory, from before its query runs until its body
/// is sent or dropped.
#[derive(Debug)]
pub struct Slot {
    /// Held only so that dropping the slot releases it.
    _permit: OwnedSemaphorePermit,
}

impl Slots {
    pub fn new(count: usize) -> Self {
        // Zero would block every query forever, and `Semaphore::new` panics
        // above `MAX_PERMITS`.
        Self(Arc::new(Semaphore::new(
            count.clamp(1, Semaphore::MAX_PERMITS),
        )))
    }

    /// Waits for a free slot.
    pub async fn take(&self) -> Result<Slot, AppError> {
        // Acquiring fails only on a closed semaphore; nothing here closes it.
        Arc::clone(&self.0)
            .acquire_owned()
            .await
            .map(|permit| Slot { _permit: permit })
            .map_err(|_| EngineError::Unavailable.into())
    }
}

/// `response` with its body holding `slot` until the last chunk is out.
pub fn hold(response: Response, slot: Slot) -> Response {
    response.map(|body| {
        let mut data = body.into_data_stream();
        let mut slot = Some(slot);
        Body::from_stream(futures_util::stream::poll_fn(move |cx| {
            let next = ready!(data.poll_next_unpin(cx));
            if next.is_none() {
                drop(slot.take());
            }
            Poll::Ready(next)
        }))
    })
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use axum::body::{Bytes, to_bytes};
    use axum::http::{Method, StatusCode};
    use bi_engine::limits::Output;
    use bi_store::models::Role;
    use tower::ServiceExt;

    use super::*;
    use crate::query::cache::Owner;
    use crate::query::filters::FilterValues;
    use crate::query::json_response;
    use crate::test_support::{self, api_request, fixtures, signed_in};

    fn held(slot: Slot) -> Response {
        hold(json_response(vec![Bytes::from_static(b"[1]")]), slot)
    }

    async fn all_taken(slots: &Slots, count: usize) -> Vec<Slot> {
        let mut taken = Vec::new();
        for _ in 0..count {
            taken.push(slots.take().await.unwrap());
        }
        taken
    }

    async fn is_waiting(slots: &Slots) -> bool {
        tokio::time::timeout(Duration::from_millis(50), slots.take())
            .await
            .is_err()
    }

    #[tokio::test]
    async fn a_fifth_result_waits_until_a_body_is_read_to_its_end() {
        let slots = Slots::new(4);
        let mut bodies = Vec::new();
        for slot in all_taken(&slots, 4).await {
            bodies.push(held(slot).into_body().into_data_stream());
        }
        assert!(
            is_waiting(&slots).await,
            "fifth ran while four bodies were unread"
        );

        let first = &mut bodies[0];
        assert_eq!(first.next().await.unwrap().unwrap(), "[1]");
        assert!(is_waiting(&slots).await, "freed before the body ended");
        assert!(first.next().await.is_none());
        // The stream is still alive: the end of the body freed the slot.
        let fifth = tokio::time::timeout(Duration::from_secs(5), slots.take()).await;
        assert!(fifth.unwrap().is_ok());
    }

    #[tokio::test]
    async fn a_client_that_goes_away_frees_its_slot() {
        let slots = Slots::new(2);
        let mut taken = all_taken(&slots, 2).await;
        let unread = held(taken.remove(0));
        // Two chunks; the client leaves after the first.
        let two = vec![Bytes::from_static(b"[1,"), Bytes::from_static(b"2]")];
        let mut partly = hold(json_response(two), taken.remove(0))
            .into_body()
            .into_data_stream();
        assert!(partly.next().await.is_some());
        assert_eq!(slots.0.available_permits(), 0);

        drop(unread);
        assert_eq!(
            slots.0.available_permits(),
            1,
            "an unread body kept its slot"
        );
        drop(partly);
        assert_eq!(
            slots.0.available_permits(),
            2,
            "a half-read body kept its slot"
        );
    }

    #[tokio::test]
    async fn a_cache_hit_takes_no_slot() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "alpha", true).await;
        let folder = fixtures::folder(&state.pool, "A", 0).await;
        let dashboard = fixtures::dashboard(&state.pool, folder.id, "D").await;
        let widget = fixtures::sql_widget(&state.pool, dashboard.id, project.id, "SELECT 1").await;
        let owner = Owner {
            widget_id: widget.id,
            dashboard_id: dashboard.id,
            project_id: project.id,
        };
        let cached = Output {
            chunks: vec![b"{\"cached\":true}".to_vec()],
            rows: 1,
            truncated: false,
        };
        test_support::warm_widget(&state, owner, FilterValues::new(), cached).await;
        let _taken = all_taken(&state.slots, 4).await;

        let uri = format!("/api/v1/widgets/{}/run", widget.id);
        let request = api_request(
            Method::POST,
            &uri,
            Some(&cookie),
            Some(serde_json::json!({ "filters": {} })),
        );
        let sent = tokio::time::timeout(
            Duration::from_secs(5),
            crate::routes::router(state.clone()).oneshot(request),
        )
        .await
        .expect("a cache hit waited for a slot")
        .unwrap();
        assert_eq!(sent.status(), StatusCode::OK);
        let body = to_bytes(sent.into_body(), 1024).await.unwrap();
        assert_eq!(&body[..], b"{\"cached\":true}");
    }

    /// Needs `just test-db`: four exports whose bodies nobody reads hold the
    /// four slots, so a fifth run waits; reading one through frees it.
    #[cfg(feature = "live-db")]
    #[tokio::test]
    async fn a_fifth_export_waits_while_four_bodies_are_unread() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::live_project(&state.pool, 5000).await;
        let folder = fixtures::folder(&state.pool, "A", 0).await;
        let dashboard = fixtures::dashboard(&state.pool, folder.id, "D").await;
        let widget =
            fixtures::sql_widget(&state.pool, dashboard.id, project.id, "SELECT 1 AS n").await;
        let uri = format!("/api/v1/widgets/{}/export.csv", widget.id);
        let export = || {
            let request = api_request(
                Method::POST,
                &uri,
                Some(&cookie),
                Some(serde_json::json!({ "filters": {} })),
            );
            crate::routes::router(state.clone()).oneshot(request)
        };

        let mut unread = Vec::new();
        for _ in 0..4 {
            let response = export().await.unwrap();
            assert_eq!(response.status(), StatusCode::OK);
            unread.push(response);
        }
        let fifth = export();
        tokio::pin!(fifth);
        let waited = tokio::time::timeout(Duration::from_millis(200), &mut fifth).await;
        assert!(
            waited.is_err(),
            "fifth export ran while four bodies were unread"
        );

        let first = unread.remove(0);
        let body = to_bytes(first.into_body(), 1024).await.unwrap();
        assert_eq!(&body[..], "\u{feff}n\r\n1\r\n".as_bytes());
        let fifth = tokio::time::timeout(Duration::from_secs(10), &mut fifth).await;
        assert_eq!(fifth.unwrap().unwrap().status(), StatusCode::OK);
    }
}
