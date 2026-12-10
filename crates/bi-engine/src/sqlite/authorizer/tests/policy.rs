//! The authorizer's decisions as a function, without a database.

use super::*;

#[test]
fn only_a_read_is_allowed_and_every_other_action_is_refused() {
    let allowed = [
        ffi::SQLITE_SELECT,
        ffi::SQLITE_READ,
        ffi::SQLITE_FUNCTION,
        ffi::SQLITE_RECURSIVE,
    ];
    // Every action SQLite defines, and some it does not, as a later version
    // may add them: with names that would pass if the action were allowed.
    for action in -2..=64 {
        let verdict = allows(action, Some("orders"), Some("count"));
        assert_eq!(verdict, allowed.contains(&action), "action {action}");
    }
    for action in [
        ffi::SQLITE_CREATE_TABLE,
        ffi::SQLITE_CREATE_TEMP_TABLE,
        ffi::SQLITE_CREATE_VIEW,
        ffi::SQLITE_CREATE_VTABLE,
        ffi::SQLITE_DELETE,
        ffi::SQLITE_INSERT,
        ffi::SQLITE_UPDATE,
        ffi::SQLITE_DROP_TABLE,
        ffi::SQLITE_ALTER_TABLE,
        ffi::SQLITE_REINDEX,
        ffi::SQLITE_ANALYZE,
        ffi::SQLITE_TRANSACTION,
        ffi::SQLITE_SAVEPOINT,
        ffi::SQLITE_ATTACH,
        ffi::SQLITE_DETACH,
        ffi::SQLITE_COPY,
        i32::MAX,
        i32::MIN,
    ] {
        assert!(!allows(action, Some("orders"), Some("count")), "{action}");
    }
}

#[test]
fn a_function_is_judged_as_the_guard_judges_it() {
    for name in [
        "load_extension",
        "LOAD_EXTENSION",
        "fts3_tokenizer",
        "readfile",
        "writefile",
        "edit",
        "zipfile",
        "zeroblob",
        "randomblob",
        "sqlite_version",
        "pragma_database_list",
        "changes",
    ] {
        assert!(!allows(ffi::SQLITE_FUNCTION, None, Some(name)), "{name}");
        assert!(dialect::is_forbidden_function(name), "{name}");
    }
    for name in [
        "count",
        "json_extract",
        "strftime",
        "like",
        "->>",
        "row_number",
        "match",
    ] {
        assert!(allows(ffi::SQLITE_FUNCTION, None, Some(name)), "{name}");
    }
}

#[test]
fn a_table_is_refused_when_it_describes_the_file_or_the_session() {
    for table in [
        "dbstat",
        "DBSTAT",
        "pragma_database_list",
        "PRAGMA_table_info",
        "pragma_query_only",
        "pragma_data_version",
    ] {
        assert!(!allows(ffi::SQLITE_READ, Some(table), Some("")), "{table}");
    }
    for table in [
        "orders",
        "sqlite",
        "my_sqlite_notes",
        "dbstats",
        "pragmas",
        // SQLite's own, which it reads through the authorizer too.
        "sqlite_master",
        "SQLITE_SCHEMA",
        "sqlite_stat1",
        "sqlite_sequence",
        // The catalog's.
        "pragma_table_xinfo",
        "PRAGMA_FOREIGN_KEY_LIST",
    ] {
        assert!(allows(ffi::SQLITE_READ, Some(table), Some("")), "{table}");
    }
}

#[test]
fn a_pragma_is_refused_but_the_catalogs_two_and_the_one_fts5_reads() {
    for pragma in ["table_xinfo", "FOREIGN_KEY_LIST", "data_version"] {
        assert!(allows(ffi::SQLITE_PRAGMA, Some(pragma), None), "{pragma}");
    }
    for pragma in [
        "table_info",
        "query_only",
        "journal_mode",
        "database_list",
        "hard_heap_limit",
        "schema_version",
        "",
    ] {
        assert!(!allows(ffi::SQLITE_PRAGMA, Some(pragma), None), "{pragma}");
    }
}

#[test]
fn a_name_that_cannot_be_read_is_refused() {
    // The names are missing or not UTF-8: nothing on a list matches them.
    assert!(!allows(ffi::SQLITE_FUNCTION, None, None));
    assert!(!allows(ffi::SQLITE_READ, None, None));
    assert!(!allows(ffi::SQLITE_PRAGMA, None, None));
    let not_utf8 = [0xff_u8, 0xfe, 0];
    let ask = |action, first: *const c_char, second: *const c_char| {
        // SAFETY: the pointers are NULL or the NUL-terminated array above,
        // which outlives the call; the other arguments are ignored.
        unsafe {
            authorize(
                ptr::null_mut(),
                action,
                first,
                second,
                ptr::null(),
                ptr::null(),
            )
        }
    };
    let bad: *const c_char = not_utf8.as_ptr().cast();
    assert_eq!(
        ask(ffi::SQLITE_FUNCTION, ptr::null(), bad),
        ffi::SQLITE_DENY
    );
    assert_eq!(ask(ffi::SQLITE_READ, bad, ptr::null()), ffi::SQLITE_DENY);
    assert_eq!(
        ask(ffi::SQLITE_FUNCTION, ptr::null(), ptr::null()),
        ffi::SQLITE_DENY
    );
    let count = c"count";
    assert_eq!(
        ask(ffi::SQLITE_FUNCTION, ptr::null(), count.as_ptr()),
        ffi::SQLITE_OK
    );
}
