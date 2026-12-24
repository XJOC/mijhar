use std::ffi::c_int;
use std::path::Path;
use std::ptr;

use libsqlite3_sys as ffi;
use sqlx::migrate::Migrator;
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection, SqliteJournalMode, SqlitePoolOptions};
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
        .after_connect(|conn, _| Box::pin(keep_plans(conn)))
        .connect_with(options)
        .await?;
    migrate(&pool).await?;
    Ok(pool)
}

// SQLite may plan a statement for the value bound to it, and then a new value
// means a new plan. `sqlx` clears the values after every run, so about half of
// what a request reads, its session first of all, was parsed again each time,
// at ten times the cost of reading it. The store keeps no statistics about its
// rows, so the values have next to nothing to tell the planner. This switch
// has no pragma.
async fn keep_plans(conn: &mut SqliteConnection) -> Result<(), sqlx::Error> {
    let mut locked = conn.lock_handle().await?;
    let on: c_int = 1;
    // SAFETY: the handle is open, and its worker thread waits for as long as
    // `locked` lives, which is longer than this call. The option takes an
    // integer and a pointer to write the old setting to, null when unwanted.
    let code = unsafe {
        ffi::sqlite3_db_config(
            locked.as_raw_handle().as_ptr(),
            ffi::SQLITE_DBCONFIG_ENABLE_QPSG,
            on,
            ptr::null_mut::<c_int>(),
        )
    };
    if code == ffi::SQLITE_OK {
        Ok(())
    } else {
        Err(sqlx::Error::Configuration(
            format!("SQLite did not keep its plans (result code {code})").into(),
        ))
    }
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
