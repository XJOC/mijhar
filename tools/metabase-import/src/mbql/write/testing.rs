//! A small shop schema and the helpers every writer test uses. Each SQL
//! text a test produces goes through the engine's template and guard, so a
//! text the engine would refuse fails the test that wrote it.

use bi_engine::{guard, template};
use serde_json::{Map, Value, json};

use super::{Context, Translated, translate};
use crate::mbql::catalog::Catalog;
use crate::mbql::read;
use crate::mbql::refusal::Refusal;

/// Orders (10), customers (11), order items (12). Order 8 is a foreign
/// key to customers' id (20); order 99 has a backtick in its name.
const FIELDS: [(i64, &str, &str, i64, Option<i64>); 17] = [
    (1, "id", "type/Integer", 10, None),
    (2, "total", "type/Decimal", 10, None),
    (3, "status", "type/Text", 10, None),
    (4, "created_at", "type/DateTimeWithLocalTZ", 10, None),
    (5, "paid", "type/Boolean", 10, None),
    (6, "note", "type/Text", 10, None),
    (7, "shipped_on", "type/Date", 10, None),
    (8, "customer_id", "type/Integer", 10, Some(20)),
    (9, "kind", "type/MySQLEnum", 10, None),
    (20, "id", "type/BigInteger", 11, None),
    (21, "name", "type/Text", 11, None),
    (22, "region", "type/Text", 11, None),
    (23, "joined_on", "type/Date", 11, None),
    (30, "order_id", "type/Integer", 12, None),
    (31, "qty", "type/Integer", 12, None),
    (32, "sku", "type/Text", 12, None),
    (99, "bad`name", "type/Text", 10, None),
];

pub(super) fn catalog() -> Catalog {
    let fields: Vec<Value> = FIELDS
        .iter()
        .map(|&(id, name, base, table, fk)| {
            let table_name = match table {
                10 => "orders",
                11 => "customers",
                _ => "order items",
            };
            let mut field = json!({"id": id, "name": name, "base_type": base,
                                   "table_id": table, "table": {"name": table_name}});
            if let Some(target) = fk {
                field["fk_target_field_id"] = json!(target);
            }
            field
        })
        .collect();
    let tables = json!([
        {"id": 10, "name": "orders"}, {"id": 11, "name": "customers"},
        {"id": 12, "name": "order items"}
    ]);
    Catalog::from_json(Value::Array(fields), tables)
}

/// `["field", {...}, id]` with the column's own type, as the builder saves it.
pub(super) fn fld(id: i64) -> Value {
    let base = FIELDS
        .iter()
        .find(|f| f.0 == id)
        .map_or("type/Text", |f| f.2);
    json!(["field", {"lib/uuid": "u", "base-type": base, "effective-type": base}, id])
}

/// The same column in a join.
pub(super) fn joined(id: i64, alias: &str) -> Value {
    let mut field = fld(id);
    field[1]["join-alias"] = json!(alias);
    field
}

pub(super) fn read_stages(stages: Vec<Value>) -> Result<crate::mbql::ast::Query, Refusal> {
    let maps: Vec<Map<String, Value>> = stages
        .into_iter()
        .map(|s| s.as_object().cloned().unwrap_or_default())
        .collect();
    read::query(&maps)
}

/// Translates the stages and proves the engine accepts the text.
pub(super) fn run(stages: Vec<Value>) -> Result<Translated, Refusal> {
    let catalog = catalog();
    let translated = translate(&Context { catalog: &catalog }, &read_stages(stages)?)?;
    let rendered = template::render(&translated.sql, &[])
        .unwrap_or_else(|e| panic!("the template refused:\n{}\n{e:?}", translated.sql));
    guard::check(&rendered.sql, "shop")
        .unwrap_or_else(|e| panic!("the guard refused:\n{}\n{e:?}", translated.sql));
    Ok(translated)
}

pub(super) fn sql(stage: Value) -> String {
    run(vec![stage]).unwrap().sql
}

pub(super) fn refusal(stage: Value) -> Refusal {
    run(vec![stage]).unwrap_err()
}

/// The condition a filter becomes, in a query that selects one column.
pub(super) fn condition(filter: Value) -> Result<String, Refusal> {
    let stage = json!({"source-table": 10, "fields": [fld(1)], "filters": [filter]});
    let sql = run(vec![stage])?.sql;
    let (_, rest) = sql.split_once("\nWHERE ").unwrap_or_default();
    Ok(rest.to_owned())
}
