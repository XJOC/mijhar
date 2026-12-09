//! Password rules and hashing: the only place that touches argon2.

use std::sync::Arc;
use std::time::Duration;

use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::{Algorithm, Argon2, Params, Version};
use tokio::sync::{OwnedSemaphorePermit, Semaphore};

use crate::error::AppError;

const MIN_CHARS: usize = 10;
const MAX_CHARS: usize = 128;
/// Memory in KiB (9 MiB), passes and lanes, fixed by the plan: one hash at a
/// time must stay within a few MB of the 50 MB budget.
const MEMORY_KIB: u32 = 9 * 1024;
const PASSES: u32 = 4;
const LANES: u32 = 1;
const SALT_BYTES: usize = 16;
/// How long a request waits for the one hashing slot before `server_busy`.
const SLOT_WAIT: Duration = Duration::from_secs(5);

/// 10 to 128 characters (not bytes). The upper bound protects the hashing
/// time, not the user.
pub fn validate(password: &str) -> Result<(), AppError> {
    let chars = password.chars().count();
    if chars < MIN_CHARS {
        Err(AppError::PasswordTooShort)
    } else if chars > MAX_CHARS {
        Err(AppError::InvalidInput)
    } else {
        Ok(())
    }
}

/// Whether the text can be an attempt at all: a sign-in with a longer
/// password fails without spending a hash.
pub fn within_limit(password: &str) -> bool {
    password.chars().count() <= MAX_CHARS
}

/// One email address: `@` between two non-empty parts, no whitespace. The
/// single check for setup and for the admin screen.
pub fn is_email(text: &str) -> bool {
    if text.chars().any(char::is_whitespace) {
        return false;
    }
    text.split_once('@').is_some_and(|(local, domain)| {
        !local.is_empty() && !domain.is_empty() && !domain.contains('@')
    })
}

/// Hashing, one at a time. Cloning shares the single slot.
#[derive(Debug, Clone)]
pub struct Hasher {
    slot: Arc<Semaphore>,
    wait: Duration,
}

impl Hasher {
    pub fn new() -> Self {
        Self::with_wait(SLOT_WAIT)
    }

    fn with_wait(wait: Duration) -> Self {
        Self {
            slot: Arc::new(Semaphore::new(1)),
            wait,
        }
    }

    /// The PHC string for `password`, with a fresh random salt.
    pub async fn hash(&self, password: String) -> Result<String, AppError> {
        let permit = self.acquire().await?;
        run_blocking(permit, move || hash_now(&password)).await?
    }

    /// Whether `password` matches `stored`. With no stored hash (unknown,
    /// disabled or password-less user) a hash is computed and thrown away, so
    /// the answer takes as long either way.
    pub async fn verify(&self, password: String, stored: Option<String>) -> Result<bool, AppError> {
        let permit = self.acquire().await?;
        run_blocking(permit, move || match stored {
            Some(stored) => Ok(matches(&password, &stored)),
            None => hash_now(&password).map(|_| false),
        })
        .await?
    }

    async fn acquire(&self) -> Result<OwnedSemaphorePermit, AppError> {
        match tokio::time::timeout(self.wait, self.slot.clone().acquire_owned()).await {
            Ok(Ok(permit)) => Ok(permit),
            Ok(Err(_)) => Err(AppError::Internal("hashing slot closed")),
            Err(_) => Err(AppError::ServerBusy),
        }
    }
}

/// The permit moves into the thread, so the slot stays taken until the hash
/// is done even when the request that asked for it is dropped.
async fn run_blocking<T: Send + 'static>(
    permit: OwnedSemaphorePermit,
    work: impl FnOnce() -> T + Send + 'static,
) -> Result<T, AppError> {
    tokio::task::spawn_blocking(move || {
        let _permit = permit;
        work()
    })
    .await
    .map_err(|_| AppError::Internal("hashing task failed"))
}

fn argon2() -> Result<Argon2<'static>, AppError> {
    let params = Params::new(MEMORY_KIB, PASSES, LANES, None)
        .map_err(|_| AppError::Internal("argon2 parameters rejected"))?;
    Ok(Argon2::new(Algorithm::Argon2id, Version::V0x13, params))
}

fn hash_now(password: &str) -> Result<String, AppError> {
    let mut salt = [0_u8; SALT_BYTES];
    getrandom::fill(&mut salt).map_err(|_| AppError::Internal("system random source failed"))?;
    let salt = SaltString::encode_b64(&salt).map_err(|_| AppError::Internal("salt encoding"))?;
    let hash = argon2()?
        .hash_password(password.as_bytes(), &salt)
        .map_err(|_| AppError::Internal("password hashing failed"))?;
    Ok(hash.to_string())
}

/// The parameters come from the stored string, so a hash made with other
/// settings still verifies. An unreadable string is a mismatch.
fn matches(password: &str, stored: &str) -> bool {
    PasswordHash::new(stored).is_ok_and(|parsed| {
        Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn length_counts_characters_not_bytes() {
        assert!(matches!(
            validate("123456789"),
            Err(AppError::PasswordTooShort)
        ));
        assert!(validate("1234567890").is_ok());
        // Ten Arabic letters are 20 bytes but ten characters.
        assert!(validate("ابتثجحخدذرز").is_ok());
        assert!(validate(&"a".repeat(128)).is_ok());
        assert!(matches!(
            validate(&"a".repeat(129)),
            Err(AppError::InvalidInput)
        ));
        assert!(within_limit(&"a".repeat(128)) && !within_limit(&"a".repeat(129)));
    }

    #[test]
    fn email_needs_one_at_between_two_parts() {
        for good in ["a@x.com", "A.B@x"] {
            assert!(is_email(good), "{good}");
        }
        for bad in [
            "", "ax.com", "@x.com", "a@", "a@b@c", "a @x.com", "a@x.com ",
        ] {
            assert!(!is_email(bad), "{bad}");
        }
    }

    #[tokio::test]
    async fn hash_is_argon2id_with_the_fixed_parameters_and_verifies() {
        let hasher = Hasher::new();
        let hash = hasher.hash("correct horse".to_owned()).await.unwrap();
        assert!(hash.starts_with("$argon2id$v=19$m=9216,t=4,p=1$"), "{hash}");
        assert!(
            hasher
                .verify("correct horse".to_owned(), Some(hash.clone()))
                .await
                .unwrap()
        );
        assert!(
            !hasher
                .verify("wrong horse".to_owned(), Some(hash.clone()))
                .await
                .unwrap()
        );
        let other = hasher.hash("correct horse".to_owned()).await.unwrap();
        assert_ne!(hash, other, "each hash has its own salt");
    }

    #[tokio::test]
    async fn no_stored_hash_never_matches() {
        let hasher = Hasher::new();
        assert!(
            !hasher
                .verify("anything at all".to_owned(), None)
                .await
                .unwrap()
        );
        let garbage = Some("not a phc string".to_owned());
        assert!(
            !hasher
                .verify("anything at all".to_owned(), garbage)
                .await
                .unwrap()
        );
    }

    #[tokio::test]
    async fn a_second_request_waits_then_gets_server_busy() {
        let hasher = Hasher::with_wait(Duration::from_millis(20));
        let held = hasher.slot.clone().acquire_owned().await.unwrap();
        let busy = hasher.hash("some password".to_owned()).await;
        assert!(matches!(busy, Err(AppError::ServerBusy)));
        drop(held);
        assert!(hasher.hash("some password".to_owned()).await.is_ok());
    }
}
