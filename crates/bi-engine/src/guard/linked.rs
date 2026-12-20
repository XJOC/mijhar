//! The only sources that can be linked are two plain key lists on one table.

use sqlparser::ast::{Expr, Ident, SelectItem, SetExpr, Statement, TableFactor};

use super::guarded_statement;
use crate::EngineError::{self, SqlUnsupported};
use crate::dialect::quote;
use crate::postgres;
use crate::source::SourceKind;

/// Column names for the caller's catalog and access checks, without SQL quoting.
#[derive(Debug, PartialEq, Eq)]
pub struct LinkedFilters {
    pub table: String,
    pub parent_key: String,
    pub parent_label: Option<String>,
    pub child_key: String,
    pub child_label: Option<String>,
    /// Execution-only template. Supply one required text variable named `parent`.
    pub child_sql: String,
}

/// Checks the two saved queries for one project. This proves only their shape.
/// The caller must verify the columns, permission to read their relationship
/// and membership of the selected key in the authorized parent list.
pub fn linked_filters(
    parent_sql: &str,
    child_sql: &str,
    project_db: &str,
    kind: SourceKind,
) -> Result<LinkedFilters, EngineError> {
    let parent = source(parent_sql, project_db, kind)?;
    let child = source(child_sql, project_db, kind)?;
    let same_table = match kind {
        SourceKind::Sqlite => parent.table.eq_ignore_ascii_case(&child.table),
        SourceKind::MySql | SourceKind::Postgres => parent.table == child.table,
    };
    let same_key = match kind {
        SourceKind::Postgres => parent.key == child.key,
        SourceKind::MySql => parent.key.to_lowercase() == child.key.to_lowercase(),
        SourceKind::Sqlite => parent.key.eq_ignore_ascii_case(&child.key),
    };
    if !same_table || same_key {
        return Err(SqlUnsupported);
    }
    Ok(LinkedFilters {
        child_sql: child.template(&parent.key, kind),
        table: child.table,
        parent_key: parent.key,
        parent_label: parent.label,
        child_key: child.key,
        child_label: child.label,
    })
}

struct Source {
    table: String,
    key: String,
    label: Option<String>,
}

impl Source {
    fn template(&self, parent: &str, kind: SourceKind) -> String {
        let table = quote(&self.table, kind);
        let key = quote(&self.key, kind);
        let label = self
            .label
            .as_ref()
            .map_or_else(String::new, |name| format!(", {}", quote(name, kind)));
        let parent = quote(parent, kind);
        let bind = "{{parent}}";
        format!(
            "SELECT DISTINCT {key}{label} FROM {table} WHERE {key} IS NOT NULL \
             AND {parent} = {bind} ORDER BY {key}"
        )
    }
}

fn source(sql: &str, project_db: &str, kind: SourceKind) -> Result<Source, EngineError> {
    let statement = guarded_statement(sql, project_db, kind)?;
    let Statement::Query(query) = &statement else {
        return Err(SqlUnsupported);
    };
    let SetExpr::Select(select) = query.body.as_ref() else {
        return Err(SqlUnsupported);
    };
    let [from] = select.from.as_slice() else {
        return Err(SqlUnsupported);
    };
    let TableFactor::Table { name, .. } = &from.relation else {
        return Err(SqlUnsupported);
    };
    let [table] = name.0.as_slice() else {
        return Err(SqlUnsupported);
    };
    let table = table.as_ident().ok_or(SqlUnsupported)?;
    let (key, label) = match select.projection.as_slice() {
        [key] => (column(key)?, None),
        [key, label] => (column(key)?, Some(column(label)?)),
        _ => return Err(SqlUnsupported),
    };
    let source = Source {
        table: identifier(table, kind)?,
        key: identifier(key, kind)?,
        label: label.map(|id| identifier(id, kind)).transpose()?,
    };

    // Compare whole trees so no extra clause, including one added to the
    // parser later, can disappear when the child template is built.
    let label = label.map_or_else(String::new, |id| format!(", {id}"));
    let mut expected = format!(
        "SELECT DISTINCT {key}{label} FROM {table} WHERE {key} IS NOT NULL ORDER BY {key}"
    );
    if statement != guarded_statement(&expected, project_db, kind)? {
        expected.push_str(" ASC");
        if statement != guarded_statement(&expected, project_db, kind)? {
            return Err(SqlUnsupported);
        }
    }
    Ok(source)
}

fn column(item: &SelectItem) -> Result<&Ident, EngineError> {
    match item {
        SelectItem::UnnamedExpr(Expr::Identifier(id)) => Ok(id),
        _ => Err(SqlUnsupported),
    }
}

fn identifier(id: &Ident, kind: SourceKind) -> Result<String, EngineError> {
    let name = &id.value;
    // Some dialects also tokenize variables as identifiers. Re-quoting a
    // variable as a column would change what the query reads.
    let valid_style = match (kind, id.quote_style) {
        (_, None) => !name.starts_with(['@', '$', ':', '?']),
        (SourceKind::MySql, Some('`'))
        | (SourceKind::Postgres, Some('"'))
        | (SourceKind::Sqlite, Some('"' | '`' | '[')) => true,
        _ => false,
    };
    if !valid_style
        || name.trim().is_empty()
        || name.contains(char::is_control)
        || name.contains("{{")
        || name.contains("[[")
    {
        return Err(SqlUnsupported);
    }
    match kind {
        // PostgreSQL normally truncates identifiers after 63 bytes, so two
        // different spellings can resolve to the same key.
        SourceKind::Postgres if name.len() > 63 => Err(SqlUnsupported),
        SourceKind::Postgres => Ok(postgres::dialect::folded(id)),
        SourceKind::MySql | SourceKind::Sqlite => Ok(name.to_owned()),
    }
}
