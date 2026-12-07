use std::sync::Arc;

use sqlx::SqlitePool;

use crate::config::Config;

/// Shared by every handler. Cloning is cheap: the pool and the config are
/// reference-counted.
#[derive(Clone)]
pub struct AppState {
    pub pool: SqlitePool,
    pub config: Arc<Config>,
}
