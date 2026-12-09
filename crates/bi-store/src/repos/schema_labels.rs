//! The names an admin gives a project's tables and columns (`schema_labels`).
//! They are not checked against the project's database: a name for a column
//! that was dropped stays, and the browser ignores it.

use std::ops::RangeInclusive;

use serde::Serialize;
use sqlx::SqlitePool;

use crate::error::StoreError;

/// The index holds at most 1000 tables and 20000 columns.
pub const MAX_PER_PROJECT: i64 = 21_000;
const MAX_COLUMNS_PER_TABLE: usize = 1000;
const NAME_CHARS: RangeInclusive<usize> = 1..=64;
const LABEL_CHARS: RangeInclusive<usize> = 1..=60;

/// Why a save did not happen.
#[derive(Debug, thiserror::Error)]
pub enum LabelsError {
    /// The request is well formed but breaks a limit. Nothing was written.
    /// The text says which, for the log.
    #[error("breaks a labels rule: {0}")]
    Refused(&'static str),
    #[error(transparent)]
    Store(#[from] StoreError),
}

impl From<sqlx::Error> for LabelsError {
    fn from(err: sqlx::Error) -> Self {
        Self::Store(err.into())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ColumnLabel {
    pub name: String,
    pub label: String,
}

/// A table's names. `label` is `None` when only its columns have names.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TableLabels {
    pub name: String,
    pub label: Option<String>,
    pub columns: Vec<ColumnLabel>,
}

/// Every name of a project, tables and columns each in name order. One
/// query, read in primary key order, so the rows arrive grouped and sorted.
pub async fn list(pool: &SqlitePool, project_id: i64) -> Result<Vec<TableLabels>, StoreError> {
    let rows: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT table_name, column_name, label FROM schema_labels WHERE project_id = ? \
         ORDER BY table_name, column_name",
    )
    .bind(project_id)
    .fetch_all(pool)
    .await?;
    let mut tables: Vec<TableLabels> = Vec::new();
    for (table, column, label) in rows {
        if tables.last().is_none_or(|last| last.name != table) {
            tables.push(TableLabels {
                name: table,
                label: None,
                columns: Vec::new(),
            });
        }
        if let Some(last) = tables.last_mut() {
            // The empty column name sorts first and holds the table's own name.
            if column.is_empty() {
                last.label = Some(label);
            } else {
                last.columns.push(ColumnLabel {
                    name: column,
                    label,
                });
            }
        }
    }
    Ok(tables)
}

/// Replaces the names of one table and its columns in one transaction. No
/// label and no columns deletes them. A missing project is `NotFound`. A
/// name or label outside its limits, a column named twice, more than 1000
/// columns, or a project that would pass 21000 names is `Refused`, and
/// nothing is written. Labels are stored without the spaces around them.
pub async fn replace_table(
    pool: &SqlitePool,
    project_id: i64,
    table: &str,
    label: Option<&str>,
    columns: &[ColumnLabel],
) -> Result<TableLabels, LabelsError> {
    let saved = checked(table, label, columns)?;
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let found: Option<i64> = sqlx::query_scalar("SELECT id FROM projects WHERE id = ?")
        .bind(project_id)
        .fetch_optional(&mut *tx)
        .await?;
    found.ok_or(StoreError::NotFound)?;
    sqlx::query("DELETE FROM schema_labels WHERE project_id = ? AND table_name = ?")
        .bind(project_id)
        .bind(table)
        .execute(&mut *tx)
        .await?;
    let own = saved.label.iter().map(|label| ("", label.as_str()));
    let named = saved
        .columns
        .iter()
        .map(|c| (c.name.as_str(), c.label.as_str()));
    for (column, text) in own.chain(named) {
        sqlx::query(
            "INSERT INTO schema_labels (project_id, table_name, column_name, label) \
             VALUES (?, ?, ?, ?)",
        )
        .bind(project_id)
        .bind(table)
        .bind(column)
        .bind(text)
        .execute(&mut *tx)
        .await?;
    }
    let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM schema_labels WHERE project_id = ?")
        .bind(project_id)
        .fetch_one(&mut *tx)
        .await?;
    if total > MAX_PER_PROJECT {
        return Err(LabelsError::Refused("a project holds 21000 names at most"));
    }
    tx.commit().await?;
    Ok(saved)
}

/// The request as it will be stored, or why it is refused.
fn checked(
    table: &str,
    label: Option<&str>,
    columns: &[ColumnLabel],
) -> Result<TableLabels, LabelsError> {
    if !NAME_CHARS.contains(&table.chars().count()) {
        return Err(LabelsError::Refused("a table name is 1 to 64 characters"));
    }
    if columns.len() > MAX_COLUMNS_PER_TABLE {
        return Err(LabelsError::Refused(
            "a table takes 1000 column names at most",
        ));
    }
    let label = label.map(clean_label).transpose()?;
    let mut cleaned = Vec::with_capacity(columns.len());
    for column in columns {
        if !NAME_CHARS.contains(&column.name.chars().count()) {
            return Err(LabelsError::Refused("a column name is 1 to 64 characters"));
        }
        cleaned.push(ColumnLabel {
            name: column.name.clone(),
            label: clean_label(&column.label)?,
        });
    }
    cleaned.sort_by(|a, b| a.name.cmp(&b.name));
    if cleaned.windows(2).any(|pair| pair[0].name == pair[1].name) {
        return Err(LabelsError::Refused("a column is named twice"));
    }
    Ok(TableLabels {
        name: table.to_owned(),
        label,
        columns: cleaned,
    })
}

/// One line of 1 to 60 characters once the spaces around it are cut.
fn clean_label(label: &str) -> Result<String, LabelsError> {
    if label.contains(['\n', '\r']) {
        return Err(LabelsError::Refused("a label is one line"));
    }
    let trimmed = label.trim();
    if !LABEL_CHARS.contains(&trimmed.chars().count()) {
        return Err(LabelsError::Refused("a label is 1 to 60 characters"));
    }
    Ok(trimmed.to_owned())
}
