//! Helpers shared by the unit tests of several modules.

use std::error::Error;
use std::sync::Arc;

use tempfile::TempDir;

use crate::config::Config;
use crate::state::AppState;

pub type TestResult<T> = Result<T, Box<dyn Error>>;

pub const PUBLIC_URL: &str = "https://bi.example.com";

pub fn config(dir: &TempDir) -> TestResult<Config> {
    Ok(Config {
        bind_addr: "127.0.0.1:0".parse()?,
        database_path: dir.path().join("app.db"),
        public_url: PUBLIC_URL.parse()?,
        oidc: None,
        allowed_email_domains: Vec::new(),
    })
}

/// A state over a fresh database. The directory must outlive the pool.
pub async fn state() -> TestResult<(TempDir, AppState)> {
    let dir = tempfile::tempdir()?;
    let config = config(&dir)?;
    let pool = bi_store::db::open(&config.database_path).await?;
    let state = AppState {
        pool,
        config: Arc::new(config),
    };
    Ok((dir, state))
}
