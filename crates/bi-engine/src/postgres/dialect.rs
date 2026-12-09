//! PostgreSQL rules the SQL guard applies.

use sqlparser::ast::Ident;
use sqlparser::dialect::PostgreSqlDialect;

pub(crate) const DIALECT: PostgreSqlDialect = PostgreSqlDialect {};

/// Functions refused by exact name. They read server files, stall a
/// connection, take locks that outlive the query, change session settings
/// (including the read-only one), read a table named in a text argument, or
/// run SQL given as text, which the guard cannot see.
const FORBIDDEN_FUNCTIONS: &[&str] = &[
    "pg_sleep",
    "pg_sleep_for",
    "pg_sleep_until",
    "set_config",
    "pg_notify",
    "pg_terminate_backend",
    "pg_cancel_backend",
    "pg_reload_conf",
    "pg_promote",
    "dblink",
    // `pageinspect`: raw pages of a table named in text.
    "get_raw_page",
    // `tablefunc`: reads the table named in the first argument.
    "connectby",
];

/// Families of functions, refused by prefix.
const FORBIDDEN_PREFIXES: &[&str] = &[
    "pg_read_",
    "pg_ls_",
    "pg_advisory_",
    "pg_try_advisory_",
    "pg_logical_",
    "pg_replication_",
    "pg_create_",
    "pg_drop_",
    "pg_switch_",
    "pg_rotate_",
    "dblink_",
    "lo_",
    // They dump the rows of a table, schema or database named in text. The
    // `_xmlschema` and `_and_xmlschema` variants share the prefix.
    "table_to_xml",
    "schema_to_xml",
    "database_to_xml",
    // `pageinspect`: tuple data of a page.
    "heap_page_",
];

/// Functions that run the SQL in their argument; the guard sees only the
/// text, so the schema rule would not hold for it.
const SQL_RUNNERS: &[&str] = &[
    "ts_stat",
    "ts_rewrite",
    // `tablefunc`: `crosstab(text)` runs the query it is given.
    "crosstab",
    "crosstab2",
    "crosstab3",
    "crosstab4",
    "query_to_xml",
    "query_to_xmlschema",
    "query_to_xml_and_xmlschema",
    "cursor_to_xml",
    "cursor_to_xmlschema",
];

/// PostgreSQL folds an unquoted name to lower case and keeps a quoted one
/// as written, so `PG_SLEEP()` and `pg_sleep()` are the same call.
pub(crate) fn folded(ident: &Ident) -> String {
    if ident.quote_style.is_some() {
        ident.value.clone()
    } else {
        ident.value.to_lowercase()
    }
}

/// `name` is the function's last name part, in any letter case.
pub(crate) fn is_forbidden_function(name: &str) -> bool {
    let name = name.to_lowercase();
    FORBIDDEN_FUNCTIONS.contains(&name.as_str())
        || SQL_RUNNERS.contains(&name.as_str())
        || FORBIDDEN_PREFIXES.iter().any(|p| name.starts_with(p))
        // `pg_stat_file`, `pg_file_*` and any other file reader.
        || (name.starts_with("pg_") && name.contains("file"))
}

/// A relation that is not qualified resolves through `search_path`, but the
/// system catalogs are always searched first. They list every schema, so they
/// count as another schema.
pub(crate) fn is_system_relation(name: &str) -> bool {
    name.to_lowercase().starts_with("pg_")
}
