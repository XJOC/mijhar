//! Failed password sign-ins per email, in memory: a restart clears them on
//! purpose, and nothing about an attempt reaches the database.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use sha2::{Digest, Sha256};

/// Attempts allowed per email inside the window; the next one is refused.
const MAX_ATTEMPTS: u32 = 5;
const WINDOW: Duration = Duration::from_secs(15 * 60);
/// At most this many emails are tracked. When full, an untracked email is
/// refused instead of evicting another, so filling the counter with fake
/// emails cannot buy unlimited guesses for a real one.
const MAX_EMAILS: usize = 1000;

#[derive(Debug, Clone, Copy)]
struct Count {
    attempts: u32,
    /// The first attempt of the window: later ones do not extend it.
    since: Instant,
}

/// One email, whatever its case and the spaces around it. A digest, because
/// the address is whatever the visitor sent: kept as text, a thousand of them
/// could hold as much memory as a thousand request bodies.
type Key = [u8; 32];

fn key(email: &str) -> Key {
    Sha256::digest(email.trim().to_lowercase().as_bytes()).into()
}

#[derive(Clone)]
pub struct Attempts(Arc<Mutex<HashMap<Key, Count>>>);

impl Attempts {
    pub fn new() -> Self {
        Self(Arc::new(Mutex::new(HashMap::new())))
    }

    /// Counts an attempt before it is checked, so concurrent requests cannot
    /// all slip under the limit. Returns the seconds left in the window when
    /// the email has used up its attempts, or when the counter is full and
    /// cannot track it; a refused request does not count again.
    pub fn begin(&self, email: &str) -> Result<(), u64> {
        let now = Instant::now();
        let key = key(email);
        // The map holds plain counters, so a poisoned lock is still usable.
        let mut map = self.0.lock().unwrap_or_else(|e| e.into_inner());

        if let Some(count) = map.get_mut(&key) {
            let age = now.duration_since(count.since);
            if age >= WINDOW {
                *count = Count {
                    attempts: 1,
                    since: now,
                };
            } else if count.attempts >= MAX_ATTEMPTS {
                // Rounded up, so a client that waits this long is let in.
                return Err(WINDOW.saturating_sub(age).as_secs() + 1);
            } else {
                count.attempts += 1;
            }
            return Ok(());
        }

        if map.len() >= MAX_EMAILS {
            map.retain(|_, count| now.duration_since(count.since) < WINDOW);
        }
        if map.len() >= MAX_EMAILS {
            tracing::warn!("password sign-in refused: attempt counter is full");
            return Err(WINDOW.as_secs());
        }
        map.insert(
            key,
            Count {
                attempts: 1,
                since: now,
            },
        );
        Ok(())
    }

    /// A successful sign-in clears the email's count.
    pub fn succeeded(&self, email: &str) {
        let mut map = self.0.lock().unwrap_or_else(|e| e.into_inner());
        map.remove(&key(email));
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
        let tracked = attempts.0.lock().unwrap().len();
        assert!(tracked <= MAX_EMAILS);
    }

    #[test]
    fn a_full_counter_refuses_an_untracked_email() {
        let attempts = Attempts::new();
        for n in 0..MAX_EMAILS {
            assert!(attempts.begin(&format!("user{n}@x.com")).is_ok());
        }
        assert!(
            attempts.begin("new@x.com").is_err(),
            "an email that cannot be counted must not be let in"
        );
        assert!(
            attempts.begin("user0@x.com").is_ok(),
            "tracked emails keep counting"
        );
    }

    #[test]
    fn expired_entries_are_dropped_to_make_room() {
        let attempts = Attempts::new();
        let old = Instant::now()
            .checked_sub(WINDOW + Duration::from_secs(1))
            .unwrap();
        {
            let mut map = attempts.0.lock().unwrap();
            for n in 0..MAX_EMAILS {
                map.insert(
                    key(&format!("user{n}@x.com")),
                    Count {
                        attempts: 1,
                        since: old,
                    },
                );
            }
        }
        assert!(attempts.begin("new@x.com").is_ok());
    }
}
