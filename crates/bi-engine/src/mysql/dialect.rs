//! MySQL and MariaDB rules the SQL guard applies.

use sqlparser::dialect::MySqlDialect;

pub(crate) const DIALECT: MySqlDialect = MySqlDialect {};

/// Functions that read server files, stall a connection on purpose, or hold
/// a named lock after the query ends.
const FORBIDDEN_FUNCTIONS: &[&str] = &["LOAD_FILE", "SLEEP", "BENCHMARK", "GET_LOCK"];

/// MySQL resolves built-in function names in any letter case.
pub(crate) fn is_forbidden_function(name: &str) -> bool {
    FORBIDDEN_FUNCTIONS
        .iter()
        .any(|forbidden| forbidden.eq_ignore_ascii_case(name))
}

/// `sqlparser` already expands MySQL's `/*! ... */` into tokens, but keeps
/// MariaDB's `/*M! ... */` as a comment although MariaDB runs its body.
/// `body` is the comment's text between `/*` and `*/`.
pub(crate) fn is_executable_comment(body: &str) -> bool {
    body.starts_with("M!")
}
