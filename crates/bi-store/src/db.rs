use std::path::Path;

use sqlx::SqlitePool;
use sqlx::migrate::Migrator;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions};

use crate::error::StoreError;

// Each connection keeps its own page cache, so the pool size multiplies it.
const MAX_CONNECTIONS: u32 = 4;
// Negative means KiB: 1 MB per connection instead of SQLite's default 2 MB.
const CACHE_SIZE_KIB: &str = "-1024";

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

/// Opens (creating if missing) the application database and applies any
/// pending migrations. The pragmas are applied to every new connection.
pub async fn open(path: &Path) -> Result<SqlitePool, StoreError> {
    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal)
        .pragma("cache_size", CACHE_SIZE_KIB);
    let pool = SqlitePoolOptions::new()
        .max_connections(MAX_CONNECTIONS)
        .connect_with(options)
        .await?;
    MIGRATOR.run(&pool).await?;
    Ok(pool)
}
