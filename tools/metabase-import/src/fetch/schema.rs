//! The allowlist for what names the data rather than a question or a
//! dashboard: collections, columns, tables and databases. The same rules as
//! `scripts/metabase-export.jq` (see `filter.rs`).

use serde_json::{Value, json};

use super::filter::{Filtered, Shape, edit, keep, wrong};

/// `personal` says only that the collection has an owner: Metabase's
/// `personal_owner_id` is never kept.
pub(super) fn collection(value: Value) -> Filtered {
    if !value.is_object() {
        return Err(wrong("a collection object", &value));
    }
    let personal = value.get("personal_owner_id").is_some_and(|v| !v.is_null());
    let mut kept = keep(value, &["id", "name", "location"])?;
    if let Some(map) = kept.as_object_mut() {
        map.insert("personal".to_owned(), Value::Bool(personal));
    }
    Ok(kept)
}

pub(super) fn field(value: Value) -> Filtered {
    let mut field = keep(
        value,
        &[
            "id",
            "name",
            "display_name",
            "base_type",
            "table",
            "table_id",
            "fk_target_field_id",
        ],
    )?;
    edit(&mut field, "table", |v| keep(v, &["name", "schema"]))?;
    Ok(field)
}

pub(super) fn table(value: Value) -> Filtered {
    keep(value, &["id", "name", "display_name", "schema", "db_id"])
}

/// The columns of one table a question reads, for a join that adds all its
/// table's columns. Those Metabase marks sensitive or retired are left out.
pub(super) fn table_fields(value: &Value) -> Result<Vec<Value>, Shape> {
    let table = value
        .get("id")
        .filter(|id| id.is_number())
        .ok_or_else(|| Shape("a table has no numeric id".to_owned()))?;
    let columns = value
        .get("fields")
        .and_then(Value::as_array)
        .ok_or_else(|| Shape("a table response has no fields list".to_owned()))?;
    let shown = columns.iter().filter(|column| {
        let visibility = column.get("visibility_type").and_then(Value::as_str);
        !matches!(visibility, Some("sensitive" | "retired"))
    });
    shown
        .map(|column| {
            let mut kept = keep(column.clone(), &["id", "name", "base_type", "table_id"])?;
            if let Some(map) = kept.as_object_mut() {
                let held = map.entry("table_id").or_insert(Value::Null);
                if held.is_null() || *held == Value::Bool(false) {
                    *held = table.clone();
                }
            }
            Ok(kept)
        })
        .collect()
}

fn text_or_null(value: Option<&Value>) -> Value {
    value
        .filter(|v| v.is_string())
        .cloned()
        .unwrap_or(Value::Null)
}

/// A port is a number, or digits in a string in some versions.
fn port_or_null(value: Option<&Value>) -> Value {
    match value {
        Some(Value::Number(port)) => Value::Number(port.clone()),
        Some(Value::String(port)) if port.bytes().all(|b| b.is_ascii_digit()) => {
            port.parse::<u64>().map_or(Value::Null, Value::from)
        }
        _ => Value::Null,
    }
}

/// Where the import finds or creates a database. Each field is picked by its
/// name from `details`, and none is copied whole: the password, the tunnel
/// and SSL keys and the extra connection options live there.
pub(super) fn database(value: &Value) -> Filtered {
    if !value.is_object() {
        return Err(wrong("a database object", value));
    }
    let id = value
        .get("id")
        .filter(|id| id.is_number())
        .ok_or_else(|| Shape("a database has no numeric id".to_owned()))?;
    let details = value.get("details").filter(|d| d.is_object());
    let detail = |key: &str| details.and_then(|d| d.get(key));
    let on = |key: &str| detail(key) == Some(&Value::Bool(true));
    Ok(json!({
        "id": id,
        "name": text_or_null(value.get("name")),
        "engine": text_or_null(value.get("engine")),
        "host": text_or_null(detail("host")),
        "port": port_or_null(detail("port")),
        "dbname": text_or_null(detail("dbname")),
        "user": text_or_null(detail("user")),
        "ssl": on("ssl"),
        "tunnel": on("tunnel-enabled"),
    }))
}
