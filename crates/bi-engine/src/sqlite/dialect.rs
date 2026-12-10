//! SQLite rules the SQL guard applies.
//!
//! The connection is read-only and `query_only`, and still `ATTACH` reads
//! another file through it and `VACUUM INTO` creates one, so the guard is the
//! first wall against both and SQLite's authorizer (`authorizer.rs`) the
//! second: everything here is a refusal that has a test.

use sqlparser::dialect::SQLiteDialect;

pub(crate) const DIALECT: SQLiteDialect = SQLiteDialect {};

/// Functions refused by exact name. A SQLite function is global and cannot be
/// qualified, so the name alone decides.
const FORBIDDEN_FUNCTIONS: &[&str] = &[
    // Loads native code. It is off in the session, and refused all the same.
    "load_extension",
    "fts3_tokenizer",
    // The shell's own functions. The library has none of them, but a name that
    // is free today may be taken by a build tomorrow.
    "readfile",
    "writefile",
    "edit",
    "fsdir",
    "zipfile",
    "zipfile_cds",
    // A value of any size from one small number, which the server then holds.
    "randomblob",
    "zeroblob",
    // What the connection last did: state of the session, not of the data.
    "changes",
    "total_changes",
    "last_insert_rowid",
];

/// Families refused by prefix: the library's own information (`sqlite_version`
/// and the rest) and the pragmas as functions, which also answer the path of
/// the file (`pragma_database_list`).
const FORBIDDEN_PREFIXES: &[&str] = &["sqlite_", "pragma_"];

/// SQLite compares names without regard to ASCII letter case, and only those.
fn is(name: &str, wanted: &str) -> bool {
    name.eq_ignore_ascii_case(wanted)
}

/// `name` is the function's last name part, in any letter case.
pub(crate) fn is_forbidden_function(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    FORBIDDEN_FUNCTIONS.contains(&lower.as_str())
        || FORBIDDEN_PREFIXES
            .iter()
            .any(|prefix| lower.starts_with(prefix))
}

/// Tables the library makes up or keeps for itself: the schema table, the
/// pragma functions used as tables, and `dbstat`. Qualified with `main` or
/// not, they are another database as far as a project goes.
pub(crate) fn is_system_relation(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower == "dbstat"
        || FORBIDDEN_PREFIXES
            .iter()
            .any(|prefix| lower.starts_with(prefix))
}

/// `qualifier` is a schema written before a name. Only the project's own
/// (`main`) is allowed; `temp` and anything attached are not.
pub(crate) fn is_project_schema(qualifier: &str, project_db: &str) -> bool {
    is(qualifier, project_db)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn functions_are_judged_in_any_letter_case() {
        for name in [
            "load_extension",
            "LOAD_EXTENSION",
            "Fts3_Tokenizer",
            "zeroblob",
            "RandomBlob",
            "sqlite_version",
            "SQLITE_SOURCE_ID",
            "sqlite_compileoption_used",
            "pragma_database_list",
            "PRAGMA_table_info",
            "last_insert_rowid",
            "changes",
        ] {
            assert!(is_forbidden_function(name), "{name}");
        }
        for name in ["strftime", "json_each", "printf", "random", "abs", "length"] {
            assert!(!is_forbidden_function(name), "{name}");
        }
    }

    #[test]
    fn system_relations_are_the_schema_table_the_pragmas_and_dbstat() {
        for name in [
            "sqlite_master",
            "SQLITE_SCHEMA",
            "sqlite_temp_master",
            "sqlite_sequence",
            "sqlite_stat1",
            "pragma_table_info",
            "dbstat",
            "DBSTAT",
        ] {
            assert!(is_system_relation(name), "{name}");
        }
        for name in ["orders", "sqlite", "pragmas", "dbstats", "my_sqlite_notes"] {
            assert!(!is_system_relation(name), "{name}");
        }
    }

    #[test]
    fn only_the_project_schema_qualifies_a_name() {
        assert!(is_project_schema("main", "main"));
        assert!(is_project_schema("MAIN", "main"));
        assert!(!is_project_schema("temp", "main"));
        assert!(!is_project_schema("other", "main"));
    }
}
