//! A viewer who changes a filter or closes the page in the middle of a query:
//! the server drops the run wherever it happens to wait.

use std::future::poll_fn;
use std::pin::pin;
use std::task::Poll;

/// Runs `query` until it has waited `waits` times, then drops it there. Gives
/// its output if it ended first.
pub async fn left_after<T>(waits: usize, query: impl Future<Output = T>) -> Option<T> {
    let mut query = pin!(query);
    let mut waited = 0;
    poll_fn(|cx| {
        if let Poll::Ready(output) = query.as_mut().poll(cx) {
            return Poll::Ready(Some(output));
        }
        if waited == waits {
            return Poll::Ready(None);
        }
        waited += 1;
        Poll::Pending
    })
    .await
}
