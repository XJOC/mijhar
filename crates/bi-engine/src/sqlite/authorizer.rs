//! The wall behind the SQL guard, built into SQLite itself. Every connection to
//! a project's file gets an authorizer that lets a statement read and nothing
//! else, and limits below SQLite's own defaults, so a statement the guard let
//! through by mistake is refused by the engine that would have run it.
//!
//! This is the only module here with `unsafe`: `sqlx` lends the raw handle of a
//! connection but has no call for either, so they go to SQLite's C API
//! directly, on that handle and nothing else.

use std::ffi::{CStr, c_char, c_int, c_void};
use std::ptr::{self, NonNull};

use libsqlite3_sys as ffi;
use sqlx::sqlite::SqliteConnection;

use crate::sqlite::dialect;

/// Per-connection limits (`sqlite3_limit`), each below SQLite's default for a
/// reason of this server's. A statement past one fails with `SQLITE_TOOBIG`
/// or `SQLITE_ERROR` on its own connection.
const LIMITS: [(c_int, c_int); 6] = [
    // One string or blob, however it is built (`printf`, `||`, `replace`,
    // `hex`) or read from the file. SQLite's own 1 GB is eight times the heap
    // limit, so a value that big takes the memory of every other request
    // before it fails; 32 MiB fails alone, and is far over any cell a
    // dashboard shows.
    (ffi::SQLITE_LIMIT_LENGTH, 32 << 20),
    // A hand-written report is a few KB. Past 1 MiB the text is a generator
    // gone wrong, and its parse tree is paid from the heap every request
    // shares.
    (ffi::SQLITE_LIMIT_SQL_LENGTH, 1 << 20),
    // SQLite's code generator recurses once for each level, on the 2 MiB stack
    // of the thread a `sqlx` connection runs on, and a stack overflow in C
    // ends the whole server, not the query. SQLite's default of 1000 is sized
    // for stacks of its own choosing; 200 levels are far past what a person
    // writes (a list is `IN (...)`, not `OR` after `OR`).
    (ffi::SQLITE_LIMIT_EXPR_DEPTH, 200),
    // The second lock on `ATTACH`, which the authorizer already refuses: with
    // none allowed, a file cannot be attached even if one wall is lost.
    (ffi::SQLITE_LIMIT_ATTACHED, 0),
    // A `LIKE` that starts with `%` costs the pattern's length times the
    // text's, and the explorer's search box turns whatever is typed into one.
    // 4 KiB is a paragraph; SQLite's default is 50,000.
    (ffi::SQLITE_LIMIT_LIKE_PATTERN_LENGTH, 4_096),
    // A sort that starts helper threads would be threads beyond the two the
    // server's runtime has and the one a connection already is.
    (ffi::SQLITE_LIMIT_WORKER_THREADS, 0),
];

/// What the engine's own catalog reads through these same connections
/// (`catalog.rs`): two pragmas, as table functions. The guard still refuses
/// both in a query someone wrote.
const CATALOG_PRAGMAS: &[&str] = &["table_xinfo", "foreign_key_list"];

/// What SQLite's own modules ask while a statement runs: FTS5 reads the file's
/// change counter on every query of a full-text table. It only reads.
const INTERNAL_PRAGMAS: &[&str] = &["data_version"];

/// Whether the statement being prepared may contain this action. `first` and
/// `second` are the two names SQLite gives with each action: for `READ` the
/// table and the column, for `FUNCTION` nothing and the function, for `PRAGMA`
/// the pragma and its argument. Anything not listed is refused, including an
/// action a later SQLite adds.
fn allows(action: c_int, first: Option<&str>, second: Option<&str>) -> bool {
    match action {
        ffi::SQLITE_SELECT | ffi::SQLITE_RECURSIVE => true,
        ffi::SQLITE_READ => first.is_some_and(may_read),
        // The guard's own list: one place says which functions are forbidden.
        ffi::SQLITE_FUNCTION => second.is_some_and(|name| !dialect::is_forbidden_function(name)),
        ffi::SQLITE_PRAGMA => first.is_some_and(|name| {
            CATALOG_PRAGMAS
                .iter()
                .chain(INTERNAL_PRAGMAS)
                .any(|pragma| name.eq_ignore_ascii_case(pragma))
        }),
        _ => false,
    }
}

/// Every table but `dbstat`, which describes the file's pages, and the pragma
/// functions, which answer what the file's session is set to and where the
/// file is. The other `sqlite_*` tables stay readable although the guard
/// refuses them: SQLite reads its own statistics (`sqlite_stat1`) through this
/// authorizer when a query on an `ANALYZE`d file uses an R*Tree, and the
/// schema table is the catalog's.
fn may_read(table: &str) -> bool {
    let lower = table.to_ascii_lowercase();
    if lower == "dbstat" {
        return false;
    }
    match lower.strip_prefix("pragma_") {
        Some(pragma) => CATALOG_PRAGMAS.contains(&pragma),
        None => true,
    }
}

/// Puts the limits and the authorizer on a connection. Called as the pool
/// opens it, after the pragmas of the session ran (the authorizer refuses
/// every pragma but two), so a connection is never handed out without them: if
/// this fails, the pool drops the connection and tries again.
pub(crate) async fn install(conn: &mut SqliteConnection) -> Result<(), sqlx::Error> {
    let mut locked = conn.lock_handle().await?;
    let db = locked.as_raw_handle();
    set_limits(db);
    match set_authorizer(db) {
        ffi::SQLITE_OK => Ok(()),
        code => Err(sqlx::Error::Configuration(
            format!("SQLite did not take the authorizer (result code {code})").into(),
        )),
    }
}

fn set_limits(db: NonNull<ffi::sqlite3>) {
    for (limit, value) in LIMITS {
        // SAFETY: `db` is the open handle of a connection whose worker thread
        // `lock_handle` holds off for as long as its guard lives, which is
        // longer than this call, so nothing else uses the handle meanwhile.
        // The call takes the handle and two integers.
        unsafe { ffi::sqlite3_limit(db.as_ptr(), limit, value) };
    }
}

fn set_authorizer(db: NonNull<ffi::sqlite3>) -> c_int {
    // SAFETY: `db` as in `set_limits`. `authorize` is a function of the
    // program, alive for every connection, and it ignores its user data, so
    // the null pointer passed for it is never read.
    unsafe { ffi::sqlite3_set_authorizer(db.as_ptr(), Some(authorize), ptr::null_mut()) }
}

/// SQLite calls this for each action in a statement it prepares. It answers
/// from `allows`, which cannot panic: a panic here would cross into C.
unsafe extern "C" fn authorize(
    _data: *mut c_void,
    action: c_int,
    first: *const c_char,
    second: *const c_char,
    _database: *const c_char,
    _trigger_or_view: *const c_char,
) -> c_int {
    // SAFETY: SQLite gives each name as NULL or as a NUL-terminated string
    // that stays valid until this function returns.
    let (first, second) = unsafe { (text(first), text(second)) };
    if allows(action, first, second) {
        ffi::SQLITE_OK
    } else {
        ffi::SQLITE_DENY
    }
}

/// A name SQLite gave, or `None` for NULL and for bytes that are not UTF-8: a
/// name that cannot be read is not on any list, so it is refused.
///
/// # Safety
/// `ptr` is NULL or points to a NUL-terminated string valid for `'a`.
unsafe fn text<'a>(ptr: *const c_char) -> Option<&'a str> {
    if ptr.is_null() {
        return None;
    }
    // SAFETY: not NULL, and a NUL-terminated string valid for `'a` by the
    // contract of this function.
    unsafe { CStr::from_ptr(ptr) }.to_str().ok()
}

#[cfg(test)]
mod tests;
