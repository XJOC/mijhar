//! Failed password sign-ins per email, in memory: a restart clears them on
//! purpose, and nothing about an attempt reaches the database.

use std::time::{Duration, Instant};

use moka::sync::Cache;

/// Attempts allowed per email inside the window; the next one is refused.
const MAX_ATTEMPTS: u32 = 5;
const WINDOW: Duration = Duration::from_secs(15 * 60);
/// At most this many emails are tracked; the cache drops others beyond it.
const MAX_EMAILS: u64 = 1000;

#[derive(Debug, Clone, Copy)]
struct Count {
    attempts: u32,
    /// The first attempt of the window: later ones do not extend it.
    since: Instant,
}

#[derive(Clone)]
pub struct Attempts(Cache<String, Count>);

impl Attempts {
    pub fn new() -> Self {
        Self(
            Cache::builder()
                .max_capacity(MAX_EMAILS)
                .time_to_live(WINDOW)
                .build(),
        )
    }

    /// Counts an attempt before it is checked, so concurrent requests cannot
    /// all slip under the limit. Returns the seconds left in the window when
    /// the email has used up its attempts; a refused request does not count
    /// again.
    pub fn begin(&self, email: &str) -> Result<(), u64> {
        let mut retry_after = None;
        self.0
            .entry(email.trim().to_lowercase())
            .and_upsert_with(|existing| {
                let now = Instant::now();
                let current = existing
                    .map(|entry| entry.into_value())
                    .filter(|count| now.duration_since(count.since) < WINDOW);
                match current {
                    Some(count) if count.attempts >= MAX_ATTEMPTS => {
                        retry_after = Some(WINDOW.saturating_sub(now.duration_since(count.since)));
                        count
                    }
                    Some(count) => Count {
                        attempts: count.attempts + 1,
                        ..count
                    },
                    None => Count {
                        attempts: 1,
                        since: now,
                    },
                }
            });
        match retry_after {
            // Rounded up, so a client that waits this long is let in.
            Some(left) => Err(left.as_secs() + 1),
            None => Ok(()),
        }
    }

    /// A successful sign-in clears the email's count.
    pub fn succeeded(&self, email: &str) {
        self.0.invalidate(&email.trim().to_lowercase());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_sixth_attempt_is_refused_until_success_clears_it() {
        let attempts = Attempts::new();
        for _ in 0..5 {
            assert!(attempts.begin("A@x.com").is_ok());
        }
        let left = attempts.begin("a@x.com").unwrap_err();
        assert!(
            (1..=15 * 60 + 1).contains(&left),
            "same email, any case: {left}"
        );
        assert!(
            attempts.begin("b@x.com").is_ok(),
            "another email is unaffected"
        );
        attempts.succeeded("a@x.com");
        assert!(attempts.begin("a@x.com").is_ok());
    }

    #[test]
    fn the_cache_has_a_written_limit() {
        let attempts = Attempts::new();
        for n in 0..3000 {
            let _ = attempts.begin(&format!("user{n}@x.com"));
        }
        attempts.0.run_pending_tasks();
        assert!(attempts.0.entry_count() <= MAX_EMAILS);
    }
}
