//! The columns and tables the filtered files name by id, which the export
//! then asks Metabase for.

use std::collections::BTreeSet;

use serde_json::Value;

/// The field ids a clause names, in either shape: `["field", 123, {...}]` or
/// MBQL 5's `["field", {...}, 123]`, and the foreign key an implicit join
/// goes through (`source-field`). A column named instead of numbered gives
/// nothing.
pub(super) fn fields(value: &Value, found: &mut BTreeSet<i64>) {
    match value {
        Value::Array(items) => {
            if items.first().and_then(Value::as_str) == Some("field") {
                for part in items.iter().take(3).skip(1) {
                    let through = part.get("source-field").and_then(Value::as_i64);
                    found.extend(part.as_i64().or(through));
                }
            }
            items.iter().for_each(|item| fields(item, found));
        }
        Value::Object(map) => map.values().for_each(|item| fields(item, found)),
        _ => {}
    }
}

/// The tables a builder question reads, in its source or in a join. A
/// question built on another names it as `"card__123"` or with
/// `source-card`, which gives nothing here.
pub(super) fn tables(value: &Value, found: &mut BTreeSet<i64>) {
    match value {
        Value::Array(items) => items.iter().for_each(|item| tables(item, found)),
        Value::Object(map) => {
            found.extend(map.get("source-table").and_then(Value::as_i64));
            map.values().for_each(|item| tables(item, found));
        }
        _ => {}
    }
}
