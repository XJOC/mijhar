use std::sync::Arc;

use bi_engine::limits::QueryLimiter;
use bi_engine::source::Sources;
use sqlx::SqlitePool;

use crate::auth::Attempts;
use crate::auth::password::Hasher;
use crate::cleanup;
use crate::config::Config;
use crate::query::cache::ResultCache;
use crate::query::exports::Exports;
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
    /// Recent widget results; shared, since the cache is a handle.
    pub cache: ResultCache,
    /// Dashboard workbooks, one at a time, and where they are made.
    pub exports: Exports,
    /// Password hashing, one at a time.
    pub hasher: Hasher,
    /// Password sign-ins per email, capped at 1000 emails.
    pub attempts: Attempts,
}

impl AppState {
    /// Starts the cache's sweep on the current runtime, so it must be called
    /// from within one.
    pub fn new(pool: SqlitePool, config: Config) -> Self {
        let cache = ResultCache::new();
        cleanup::spawn_cache_sweep(cache.clone());
        Self {
            pool,
            limiter: Arc::new(QueryLimiter::new(config.max_concurrent_queries)),
            slots: Slots::new(config.max_concurrent_queries),
            sources: Arc::new(Sources::new()),
            cache,
            exports: Exports::new(std::env::temp_dir()),
            hasher: Hasher::new(),
            attempts: Attempts::new(),
            config: Arc::new(config),
        }
    }
}
