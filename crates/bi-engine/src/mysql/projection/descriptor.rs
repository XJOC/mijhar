use sqlx::mysql::MySqlColumn;
use sqlx::{Column, TypeInfo};

use super::Projection;
use crate::EngineError;

pub(crate) fn check_description(
    plan: &Projection,
    columns: &[MySqlColumn],
) -> Result<(), EngineError> {
    check_pairs(plan, pairs(columns))
}

pub(crate) fn check_row(
    prepared: &[MySqlColumn],
    actual: &[MySqlColumn],
) -> Result<(), EngineError> {
    if same_columns(pairs(prepared), pairs(actual)) {
        Ok(())
    } else {
        Err(EngineError::ExplorerUnknownTable)
    }
}

fn same_columns<'a>(
    prepared: impl Iterator<Item = (&'a str, &'a str)>,
    actual: impl Iterator<Item = (&'a str, &'a str)>,
) -> bool {
    prepared.eq(actual)
}

fn pairs(columns: &[MySqlColumn]) -> impl ExactSizeIterator<Item = (&str, &str)> {
    columns
        .iter()
        .map(|col| (col.name(), col.type_info().name()))
}

fn check_pairs<'a>(
    plan: &Projection,
    actual: impl ExactSizeIterator<Item = (&'a str, &'a str)>,
) -> Result<(), EngineError> {
    let fields = &plan.table.columns;
    if fields.is_empty() || fields.len() != plan.column_types.len() || fields.len() != actual.len()
    {
        return Err(EngineError::ExplorerUnknownTable);
    }
    for ((field, physical), (name, wire)) in fields.iter().zip(&plan.column_types).zip(actual) {
        if field.name != name || !compatible(&field.data_type, physical, wire) {
            return Err(EngineError::ExplorerUnknownTable);
        }
    }
    Ok(())
}

// The pinned catalog proves exact sizes and precision.
fn compatible(data: &str, physical: &str, wire: &str) -> bool {
    // MariaDB's JSON alias can arrive as BLOB despite both catalog types being textual.
    if wire == "BLOB" {
        return data == "longtext" && physical == "longtext";
    }
    let unsigned = physical.strip_suffix(" unsigned");
    let base = unsigned.unwrap_or(physical);
    let Some(suffix) = base.strip_prefix(data) else {
        return false;
    };
    let width = suffix.strip_prefix('(').and_then(|s| s.strip_suffix(')'));
    let sized = width.is_some_and(digits);
    let plain = suffix.is_empty();
    if unsigned.is_some() {
        return (plain || sized)
            && matches!(
                (data, wire),
                ("int", "INT UNSIGNED") | ("bigint", "BIGINT UNSIGNED")
            );
    }
    match (data, wire) {
        ("int", "INT") | ("bigint", "BIGINT") => plain || sized,
        ("tinyint", "BOOLEAN") => width == Some("1"),
        ("tinyint", "TINYINT") => plain || (sized && width != Some("1")),
        ("decimal", "DECIMAL") => width
            .and_then(|w| w.split_once(','))
            .is_some_and(|(precision, scale)| digits(precision) && digits(scale)),
        ("varchar", "VARCHAR") | ("bit", "BIT") => sized,
        ("datetime", "DATETIME") | ("timestamp", "TIMESTAMP") => plain || sized,
        ("double", "DOUBLE")
        | ("date", "DATE")
        | ("json", "JSON")
        | ("text" | "longtext", "TEXT")
        | ("longtext", "LONGTEXT") => plain,
        _ => false,
    }
}

fn digits(value: &str) -> bool {
    !value.is_empty() && value.bytes().all(|b| b.is_ascii_digit())
}

#[cfg(test)]
mod tests;
