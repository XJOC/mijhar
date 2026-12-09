//! Requests per minute for each public link, in memory: a restart clears the
//! counts on purpose, and nothing about a visit reaches the database.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Requests one link may make inside the window, the page and the card runs
/// together; the next one is refused.
const MAX_REQUESTS: u32 = 120;
const WINDOW: Duration = Duration::from_secs(60);
/// At most this many links are tracked: twice the 200 a server may have, so
/// links cancelled within the minute cannot crowd out live ones. When full,
/// an untracked link is refused instead of evicting another.
const MAX_LINKS: usize = 400;

#[derive(Debug, Clone, Copy)]
struct Count {
    requests: u32,
    /// The first request of the window: later ones do not extend it.
    since: Instant,
}

#[derive(Clone)]
pub struct LinkRates {
    counts: Arc<Mutex<HashMap<i64, Count>>>,
    window: Duration,
}

impl LinkRates {
    pub fn new() -> Self {
        Self::with_window(WINDOW)
    }

    fn with_window(window: Duration) -> Self {
        Self {
            counts: Arc::new(Mutex::new(HashMap::new())),
            window,
        }
    }

    /// Counts a request of link `link_id`. Returns the seconds left in the
    /// window when the link has used up its requests, or when the counter is
    /// full and cannot track it; a refused request does not count again.
    pub fn begin(&self, link_id: i64) -> Result<(), u64> {
        let now = Instant::now();
        // The map holds plain counters, so a poisoned lock is still usable.
        let mut map = self.counts.lock().unwrap_or_else(|e| e.into_inner());

        if let Some(count) = map.get_mut(&link_id) {
            let age = now.duration_since(count.since);
            if age >= self.window {
                *count = Count {
                    requests: 1,
                    since: now,
                };
            } else if count.requests >= MAX_REQUESTS {
                // Rounded up, so a client that waits this long is let in.
                return Err(self.window.saturating_sub(age).as_secs() + 1);
            } else {
                count.requests += 1;
            }
            return Ok(());
        }

        if map.len() >= MAX_LINKS {
            map.retain(|_, count| now.duration_since(count.since) < self.window);
        }
        if map.len() >= MAX_LINKS {
            tracing::warn!("public link refused: request counter is full");
            return Err(self.window.as_secs());
        }
        map.insert(
            link_id,
            Count {
                requests: 1,
                since: now,
            },
        );
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_121st_request_of_a_link_is_refused_and_another_link_is_not() {
        let rates = LinkRates::new();
        for n in 1..=MAX_REQUESTS {
            assert!(rates.begin(1).is_ok(), "request {n}");
        }
        let left = rates.begin(1).unwrap_err();
        assert!((1..=61).contains(&left), "{left}");
        assert!(rates.begin(2).is_ok());
        // A refused request is not counted, so the wait does not grow.
        assert!(rates.begin(1).is_err());
    }

    #[test]
    fn a_new_window_starts_after_the_old_one_ends() {
        let rates = LinkRates::with_window(Duration::from_millis(30));
        for _ in 0..MAX_REQUESTS {
            assert!(rates.begin(1).is_ok());
        }
        assert!(rates.begin(1).is_err());
        std::thread::sleep(Duration::from_millis(40));
        assert!(rates.begin(1).is_ok());
    }

    #[test]
    fn the_counter_has_a_written_limit() {
        let rates = LinkRates::new();
        let admitted = (0..2000).filter(|id| rates.begin(*id).is_ok()).count();
        assert_eq!(admitted, MAX_LINKS);
        assert_eq!(rates.counts.lock().unwrap().len(), MAX_LINKS);
        // A tracked link keeps working while the counter is full.
        assert!(rates.begin(0).is_ok());
    }
}
