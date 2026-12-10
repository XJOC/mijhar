//! PostgreSQL rules the SQL guard applies.

use sqlparser::ast::Ident;
use sqlparser::dialect::PostgreSqlDialect;

pub(crate) const DIALECT: PostgreSqlDialect = PostgreSqlDialect {};

/// Functions refused by exact name. They change session settings (including
/// the read-only one), take locks that outlive the query, tell who and where
/// the connection is, or read a table or the catalog named in an argument.
const FORBIDDEN_FUNCTIONS: &[&str] = &[
    "set_config",
    // The time zone alone is allowed; the guard looks at the argument.
    "current_setting",
    // Both change what later queries on the connection answer.
    "setseed",
    "set_limit",
    "inet_server_addr",
    "inet_server_port",
    "inet_client_addr",
    "inet_client_port",
    // Names from the catalog by object number, in any schema.
    "format_type",
    "obj_description",
    "col_description",
    "shobj_description",
    "dblink",
    // `pageinspect`: raw pages of a table named in text.
    "get_raw_page",
    // `tablefunc` and `xml2`: read the table named in the first argument.
    "connectby",
    "xpath_table",
];

/// Keywords that answer who the connection is, with or without parentheses.
const SESSION_NAMES: &[&str] = &[
    "user",
    "current_user",
    "session_user",
    "current_role",
    "system_user",
];

/// The only `pg_` functions a query may call. The rest read other sessions'
/// SQL, the server's settings and files, or the catalog, or act on the
/// server, and new ones arrive with each version.
const REPORT_FUNCTIONS: &[&str] = &[
    "pg_typeof",
    "pg_size_pretty",
    "pg_size_bytes",
    "pg_column_size",
    // The query's own process, as `CONNECTION_ID()` is on MySQL.
    "pg_backend_pid",
];

/// Types whose text form is looked up in the catalog, so a number or a string
/// cast to one names what is in any schema. `regconfig` and `regdictionary`
/// stay, since full text search is written with them.
const CATALOG_TYPES: &[&str] = &[
    "regclass",
    "regcollation",
    "regnamespace",
    "regoper",
    "regoperator",
    "regproc",
    "regprocedure",
    "regrole",
    "regtype",
];

/// Families of functions, refused by prefix.
const FORBIDDEN_PREFIXES: &[&str] = &[
    "dblink_",
    "lo_",
    // They dump the rows of a table, schema or database named in text. The
    // `_xmlschema` and `_and_xmlschema` variants share the prefix.
    "table_to_xml",
    "schema_to_xml",
    "database_to_xml",
    // `pageinspect`: tuple data of a page.
    "heap_page_",
    // Looks a name up in the catalog, as the casts above do.
    "to_reg",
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
        || is_session_name(&name)
        || FORBIDDEN_PREFIXES.iter().any(|p| name.starts_with(p))
        || (name.starts_with("pg_") && !REPORT_FUNCTIONS.contains(&name.as_str()))
        // `has_table_privilege` and its family probe objects by name.
        || (name.starts_with("has_") && name.ends_with("_privilege"))
}

pub(crate) fn is_session_name(name: &str) -> bool {
    SESSION_NAMES
        .iter()
        .any(|keyword| keyword.eq_ignore_ascii_case(name))
}

/// `name` as written, quoted or not; `_regclass` is the array of `regclass`.
pub(crate) fn is_catalog_type(name: &str) -> bool {
    let name = name.trim_start_matches('_');
    CATALOG_TYPES
        .iter()
        .any(|catalog| catalog.eq_ignore_ascii_case(name))
}

/// A relation that is not qualified resolves through `search_path`, but the
/// system catalogs are always searched first. They list every schema, so they
/// count as another schema.
pub(crate) fn is_system_relation(name: &str) -> bool {
    name.to_lowercase().starts_with("pg_")
}
