//! How the engines spell what query builders write by hand: identifiers and
//! bind markers. The explorer and the rows wrapper share them, so a name
//! is quoted in one place.

use crate::source::SourceKind;

/// An identifier: in backticks for MySQL and double quotes for PostgreSQL and
/// SQLite, with every closing quote doubled.
pub(crate) fn quote(name: &str, kind: SourceKind) -> String {
    let quote = match kind {
        SourceKind::MySql => '`',
        SourceKind::Postgres | SourceKind::Sqlite => '"',
    };
    let doubled = format!("{quote}{quote}");
    format!("{quote}{}{quote}", name.replace(quote, &doubled))
}

/// The bind marker for the value after `bound` earlier ones.
pub(crate) fn marker(kind: SourceKind, bound: usize) -> String {
    match kind {
        SourceKind::MySql | SourceKind::Sqlite => "?".to_owned(),
        SourceKind::Postgres => format!("${}", bound + 1),
    }
}
