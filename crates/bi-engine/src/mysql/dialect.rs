//! MySQL and MariaDB rules the SQL guard applies.

use sqlparser::dialect::MySqlDialect;

pub(crate) const DIALECT: MySqlDialect = MySqlDialect {};

/// Functions no report needs: they read server files, stall a connection,
/// hold or probe a named lock, wait for replication, tell who the connection
/// is, or write to the session the next query gets.
const FORBIDDEN_FUNCTIONS: &[&str] = &[
    "LOAD_FILE",
    "SLEEP",
    "BENCHMARK",
    "GET_LOCK",
    "RELEASE_LOCK",
    "RELEASE_ALL_LOCKS",
    "IS_FREE_LOCK",
    "IS_USED_LOCK",
    "MASTER_POS_WAIT",
    "SOURCE_POS_WAIT",
    "WAIT_FOR_EXECUTED_GTID_SET",
    "WAIT_UNTIL_SQL_THREAD_AFTER_GTIDS",
    "MASTER_GTID_WAIT",
    "WSREP_SYNC_WAIT_UPTO_GTID",
    "CURRENT_USER",
    "USER",
    "SESSION_USER",
    "SYSTEM_USER",
    "CURRENT_ROLE",
    "LAST_INSERT_ID",
    // MariaDB takes a sequence of any database here, and the parser a column.
    "NEXTVAL",
    "LASTVAL",
    "SETVAL",
];

/// The `@@` variables a query may read: the ones that turn stored times into
/// local ones and name months. The rest tell about the server: its paths, its
/// host name and its settings.
const READABLE_VARIABLES: &[&str] = &["time_zone", "system_time_zone", "lc_time_names"];

/// MySQL resolves built-in function names in any letter case.
pub(crate) fn is_forbidden_function(name: &str) -> bool {
    FORBIDDEN_FUNCTIONS
        .iter()
        .any(|forbidden| forbidden.eq_ignore_ascii_case(name))
}

/// The one of those that is a call without parentheses too. It is reserved,
/// so no column can have its name unquoted.
pub(crate) fn is_session_name(name: &str) -> bool {
    name.eq_ignore_ascii_case("current_user")
}

pub(crate) fn is_readable_variable(name: &str) -> bool {
    READABLE_VARIABLES
        .iter()
        .any(|readable| readable.eq_ignore_ascii_case(name))
}
