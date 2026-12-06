use sqlx::SqlitePool;
use tempfile::TempDir;

/// A fresh database in its own temporary directory. The directory must
/// outlive the pool, so both are returned.
pub async fn fresh_db() -> (TempDir, SqlitePool) {
    let dir = tempfile::tempdir().unwrap();
    let pool = bi_store::db::open(&dir.path().join("app.db"))
        .await
        .unwrap();
    (dir, pool)
}
