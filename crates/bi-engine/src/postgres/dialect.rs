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
    // `current_user` by another name.
    "getpgusername",
    // Names from the catalog by object number, in any schema: of types, of
    // comments, of roles, and of the columns of the table that is a type.
    "format_type",
    "oidvectortypes",
    "obj_description",
    "col_description",
    "shobj_description",
    "acldefault",
    "makeaclitem",
    // Each reads the roles in a text such as `{reader=r/admin}`.
    "aclcontains",
    "aclexplode",
    "aclinsert",
    "aclremove",
    "hash_aclitem",
    "hash_aclitem_extended",
    "array_in",
    "domain_in",
    "enum_in",
    "multirange_in",
    "range_in",
    "record_in",
    // A table, a sequence or an index named in text or by number.
    "currtid",
    "currtid2",
    "row_security_active",
    "satisfies_hash_partition",
    "currval",
    "lastval",
    "nextval",
    "setval",
    "brin_desummarize_range",
    "brin_summarize_new_values",
    "brin_summarize_range",
    "gin_clean_pending_list",
    "dblink",
    // `pageinspect`: raw pages of a table or an index named in text.
    "get_raw_page",
    "bt_metap",
    "bt_multi_page_stats",
    "bt_page_items",
    "bt_page_stats",
    // `pgrowlocks`: the locks on a table named in text.
    "pgrowlocks",
    // `tablefunc` and `xml2`: read the table named in the first argument.
    "connectby",
    "xpath_table",
    // `TREAT(x AS f)` calls `f`, which the parser reads as a label.
    "treat",
];

/// Keywords that answer who the connection is, with or without parentheses.
const SESSION_NAMES: &[&str] = &[
    "user",
    "current_user",
    "session_user",
    "current_role",
    "system_user",
];

/// The other functions that need no parentheses, even where a table stands.
const BARE_FUNCTIONS: &[&str] = &[
    "current_catalog",
    "current_date",
    "current_schema",
    "current_time",
    "current_timestamp",
    "localtime",
    "localtimestamp",
];

/// The only `pg_` functions a query may call. The rest read other sessions'
/// SQL, the server's settings and files, or the catalog, or act on the
/// server, and new ones arrive with each version.
const REPORT_FUNCTIONS: &[&str] = &[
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
    // Gives a `regtype`, and a string beside one is read as another.
    "pg_typeof",
    "aclitem",
    "regclass",
    "regcollation",
    "regdatabase",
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
    // `pgstattuple`: figures of a table or an index named in text.
    "pgstat",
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
        // `regclassout(1)` says what `1::regclass` does.
        || CATALOG_TYPES.iter().any(|t| name.starts_with(t))
        || (name.starts_with("pg_") && !REPORT_FUNCTIONS.contains(&name.as_str()))
        // `has_table_privilege` and its family probe objects by name.
        || (name.starts_with("has_") && name.ends_with("_privilege"))
}

/// `s.name`, read as `name(s)`. The session's names take no value, so a column
/// may still be called `user`.
pub(crate) fn is_forbidden_attribute(name: &str) -> bool {
    is_forbidden_function(name) && !is_session_name(name)
}

pub(crate) fn is_session_name(name: &str) -> bool {
    SESSION_NAMES
        .iter()
        .any(|keyword| keyword.eq_ignore_ascii_case(name))
}

pub(crate) fn is_bare_function(name: &str) -> bool {
    BARE_FUNCTIONS
        .iter()
        .any(|function| function.eq_ignore_ascii_case(name))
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
