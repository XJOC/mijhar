use std::sync::Arc;

use bi_engine::limits::QueryLimiter;
use bi_engine::source::Sources;
use sqlx::SqlitePool;

use crate::auth::Attempts;
use crate::auth::password::Hasher;
use crate::auth::provider::Confirmations;
use crate::cleanup;
use crate::config::Config;
use crate::mail::Turn;
use crate::query::cache::ResultCache;
use crate::query::exports::Exports;
use crate::query::log::QueryLog;
use crate::query::rate::LinkRates;
use crate::query::slot::Slots;

/// Shared by every handler. Cloning is cheap: everything inside is
/// reference-counted, so there is one pool map, one query limiter and one
/// result cache per server.
#[derive(Clone)]
pub struct AppState {
    pub pool: SqlitePool,
    pub config: Arc<Config>,
    /// One connection pool per project database.
    pub sources: Arc<Sources>,
    /// Caps queries on project databases running at once.
    pub limiter: Arc<QueryLimiter>,
    /// Caps run results in memory: held until a response body is sent.
    pub slots: Slots,
    /// Writes the log row of every finished run.
    pub logs: QueryLog,
    /// Recent widget results; shared, since the cache is a handle.
    pub cache: ResultCache,
    /// Dashboard workbooks, one at a time, and where they are made.
    pub exports: Exports,
    /// Password hashing, one at a time.
    pub hasher: Hasher,
    /// Password sign-ins per email, capped at 1000 emails.
    pub attempts: Attempts,
    /// Sign-in policy writes and the final admission decision share this short lock.
    pub(crate) confirmations: Arc<tokio::sync::Mutex<Confirmations>>,
    /// One pending field review per session, capped at 1024 per server for ten minutes.
    pub(crate) field_reviews:
        Arc<tokio::sync::Mutex<crate::routes::admin::fields::reviews::Reviews>>,
    /// Public link requests per minute, by link.
    pub link_rates: LinkRates,
    /// The one place public visitors' queries wait in before they take a
    /// result slot, so however many links are open they use one of the
    /// shared slots at a time.
    pub public_turn: Slots,
    /// One mail job at a time: a scheduled check, a manual one, a test send.
    pub mail_turn: Turn,
}

impl AppState {
    /// Starts the memory sweep and the log writer on the current runtime, so it
    /// must be called from within one.
    pub fn new(pool: SqlitePool, config: Config) -> Self {
        let cache = ResultCache::new();
        let sources = Arc::new(Sources::new());
        cleanup::spawn_memory_sweep(cache.clone(), Arc::clone(&sources));
        Self {
            limiter: Arc::new(QueryLimiter::new(config.max_concurrent_queries)),
            slots: Slots::new(config.max_concurrent_queries),
            logs: QueryLog::new(pool.clone()),
            pool,
            sources,
            cache,
            exports: Exports::new(std::env::temp_dir()),
            hasher: Hasher::new(),
            attempts: Attempts::new(),
            confirmations: Arc::default(),
            field_reviews: Arc::default(),
            link_rates: LinkRates::new(),
            public_turn: Slots::new(1),
            mail_turn: Turn::new(),
            config: Arc::new(config),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support;

    #[tokio::test]
    async fn field_reviews_are_shared_only_within_one_server() {
        let (_dir, state) = test_support::state().await.unwrap();
        let handler = state.clone();
        let (_other_dir, other) = test_support::state().await.unwrap();

        assert!(Arc::ptr_eq(&state.field_reviews, &handler.field_reviews));
        assert!(!Arc::ptr_eq(&state.field_reviews, &other.field_reviews));
    }
}
