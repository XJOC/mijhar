use std::sync::Arc;

use bi_engine::limits::QueryLimiter;
use bi_engine::source::Sources;
use sqlx::SqlitePool;

use crate::config::Config;
use crate::query::cache::ResultCache;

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
    /// Recent widget results; shared, since the cache is a handle.
    pub cache: ResultCache,
}

impl AppState {
    pub fn new(pool: SqlitePool, config: Config) -> Self {
        Self {
            pool,
            limiter: Arc::new(QueryLimiter::new(config.max_concurrent_queries)),
            sources: Arc::new(Sources::new()),
            cache: ResultCache::new(),
            config: Arc::new(config),
        }
    }
}
