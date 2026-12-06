use std::error::Error;

use sqlx::SqlitePool;
use tempfile::TempDir;

// Helpers return `Result` because clippy allows `unwrap` only inside the
// test functions themselves, not in shared helpers.
pub type TestResult<T> = Result<T, Box<dyn Error>>;

/// A fresh database in its own temporary directory. The directory must
/// outlive the pool, so both are returned.
pub async fn fresh_db() -> TestResult<(TempDir, SqlitePool)> {
    let dir = tempfile::tempdir()?;
    let pool = bi_store::db::open(&dir.path().join("app.db")).await?;
    Ok((dir, pool))
}
