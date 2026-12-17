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

pub(crate) fn selectable(data: &str, physical: &str) -> bool {
    !protocol_names(data, physical).is_empty()
}

fn compatible(data: &str, physical: &str, wire: &str) -> bool {
    protocol_names(data, physical).contains(&wire)
}

// Discovery and reads must agree even when the driver loses precision or signedness.
fn protocol_names(data: &str, physical: &str) -> &'static [&'static str] {
    let unsigned = physical.strip_suffix(" unsigned");
    let base = unsigned.unwrap_or(physical);
    let Some(suffix) = base.strip_prefix(data) else {
        return &[];
    };
    let width = suffix.strip_prefix('(').and_then(|s| s.strip_suffix(')'));
    let sized = width.is_some_and(digits);
    let plain = suffix.is_empty();
    if unsigned.is_some() {
        return match data {
            "int" if plain || sized => &["INT UNSIGNED"],
            "bigint" if plain || sized => &["BIGINT UNSIGNED"],
            _ => &[],
        };
    }
    let decimal = width
        .and_then(|w| w.split_once(','))
        .is_some_and(|(precision, scale)| digits(precision) && digits(scale));
    match data {
        "int" if plain || sized => &["INT"],
        "bigint" if plain || sized => &["BIGINT"],
        "tinyint" if width == Some("1") => &["BOOLEAN"],
        "tinyint" if plain || sized => &["TINYINT"],
        "decimal" if decimal => &["DECIMAL"],
        "varchar" if sized => &["VARCHAR"],
        "bit" if sized => &["BIT"],
        "datetime" if plain || sized => &["DATETIME"],
        "timestamp" if plain || sized => &["TIMESTAMP"],
        "double" if plain => &["DOUBLE"],
        "date" if plain => &["DATE"],
        "json" if plain => &["JSON"],
        "text" if plain => &["TEXT"],
        // MariaDB's JSON alias can report BLOB only with two exact longtext types.
        "longtext" if plain => &["TEXT", "LONGTEXT", "BLOB"],
        _ => &[],
    }
}

fn digits(value: &str) -> bool {
    !value.is_empty() && value.bytes().all(|b| b.is_ascii_digit())
}

#[cfg(test)]
mod tests;
