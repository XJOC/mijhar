use std::path::Path;

use sqlx::migrate::Migrator;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions};
use sqlx::{ConnectOptions, Connection, SqlitePool};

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
        // A file on this machine does not hang up between two queries, and
        // asking first would cost each one a trip to the connection's thread.
        .test_before_acquire(false)
        .connect_with(options)
        .await?;
    migrate(&pool).await?;
    Ok(pool)
}

// Only stores between the introduction of custom roles and the move to
// one role per user have users.role_id. The published migration must keep
// its checksum. A temporary trigger runs the rename inside its transaction,
// so a failed upgrade also rolls back the rename and keeps the role IDs.
async fn migrate(pool: &SqlitePool) -> Result<(), StoreError> {
    let mut conn = pool.acquire().await?;
    let legacy: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM pragma_table_info('users') WHERE name = 'role_id')",
    )
    .fetch_one(&mut *conn)
    .await?;
    if legacy {
        conn.close_on_drop();
        // One candidate per role suffices: the colliding role itself cannot
        // already occupy one of the numbered names.
        sqlx::raw_sql(
            "CREATE TEMP TRIGGER preserve_custom_role BEFORE INSERT ON main.roles
             WHEN NEW.name IN ('مدير', 'مشاهد')
             BEGIN
                 UPDATE roles SET name = (
                     SELECT candidate FROM (
                         SELECT NEW.name || ' (' || (row_number() OVER (ORDER BY id) + 1) || ')' AS candidate,
                                id FROM roles
                     ) WHERE candidate NOT IN (SELECT name FROM roles)
                     ORDER BY id LIMIT 1
                 ) WHERE name = NEW.name;
             END;",
        )
        .execute(&mut *conn)
        .await?;
    }
    MIGRATOR.run(&mut *conn).await?;
    Ok(())
}

/// Writes a consistent copy of the whole database at `source` into `dest`
/// with `VACUUM INTO`, while the server may keep writing to it.
///
/// `source` is opened read-only, never created and never migrated, so a wrong
/// path fails instead of backing up a new empty database. SQLite refuses a
/// `dest` that exists and is not empty. `dest` should be absolute: connections
/// accept URI file names, so a relative name starting with `file:` would be
/// read as a URI.
pub async fn backup(source: &Path, dest: &str) -> Result<(), StoreError> {
    let mut conn = SqliteConnectOptions::new()
        .filename(source)
        .read_only(true)
        .connect()
        .await?;
    // Bound rather than spliced into the SQL, so quotes in the path are inert.
    let copied = sqlx::query("VACUUM INTO ?")
        .bind(dest)
        .execute(&mut conn)
        .await;
    let closed = conn.close().await;
    copied?;
    closed?;
    Ok(())
}
