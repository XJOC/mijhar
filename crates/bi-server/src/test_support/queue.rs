use std::fmt::Debug;
use std::pin::Pin;
use std::time::Duration;

use futures_util::FutureExt;

/// Polls `pending` until it holds the next place for the one permit `take`
/// gives. It is left unpolled there, so what the test changes now happens
/// after the request was allowed and before it goes on.
pub async fn queued<T, E: Debug, F: Future<Output = Result<T, E>>>(
    take: impl Fn() -> F,
    mut pending: Pin<&mut impl Future>,
) {
    let mut held = take().await.unwrap();
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            let done = pending.as_mut().now_or_never().is_some();
            assert!(!done, "the request did not wait");
            // The queue is first in, first out: a dropped permit goes to the
            // request when it waits, and back to this loop when it does not.
            drop(held);
            match tokio::task::unconstrained(take()).now_or_never() {
                None => return,
                Some(next) => held = next.unwrap(),
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .unwrap();
}
