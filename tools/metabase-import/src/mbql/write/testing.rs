//! A small shop schema and the helpers every writer test uses. Each SQL
//! text a test produces goes through the engine's template and guard, so a
//! text the engine would refuse fails the test that wrote it.

use bi_engine::{guard, template};
use serde_json::{Value, json};

use crate::export::Card;
use crate::mbql::catalog::Catalog;
use crate::mbql::refusal::Refusal;
use crate::mbql::{Context, Translated, translate};

/// Orders (10), customers (11), order items (12), events (13). Field 8 is a foreign
/// key to customers' id (20); order 99 has a backtick in its name.
const FIELDS: [(i64, &str, &str, i64, Option<i64>); 19] = [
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
    (33, "ref_id", "type/Integer", 12, Some(998)),
    (40, "happened_at", "type/DateTime", 13, None),
    (99, "bad`name", "type/Text", 10, None),
];

pub(super) fn catalog() -> Catalog {
    let fields: Vec<Value> = FIELDS
        .iter()
        .map(|&(id, name, base, table, fk)| {
            let table_name = match table {
                10 => "orders",
                11 => "customers",
                13 => "events",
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
        {"id": 12, "name": "order items"}, {"id": 13, "name": "events"}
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

/// The id the question under test has.
pub(super) const TOP: i64 = 1000;

/// A builder question in the export's own shape.
pub(super) fn card(id: i64, stages: Vec<Value>) -> Value {
    json!({"id": id, "name": format!("q{id}"), "database_id": 2,
           "dataset_query": {"lib/type": "mbql/query", "database": 2, "stages": stages}})
}

/// A SQL question.
pub(super) fn native(id: i64, sql: &str, tags: Value) -> Value {
    json!({"id": id, "name": format!("q{id}"), "database_id": 2,
           "dataset_query": {"lib/type": "mbql/query", "database": 2, "stages": [
               {"lib/type": "mbql.stage/native", "native": sql, "template-tags": tags}]}})
}

/// Translates the stages and proves the engine accepts the text.
pub(super) fn run(stages: Vec<Value>) -> Result<Translated, Refusal> {
    run_with(stages, Vec::new())
}

/// The same with other questions in the export to build on.
pub(super) fn run_with(stages: Vec<Value>, others: Vec<Value>) -> Result<Translated, Refusal> {
    let mut cards = others;
    cards.push(card(TOP, stages));
    translate_cards(cards, TOP)
}

pub(super) fn translate_cards(cards: Vec<Value>, top: i64) -> Result<Translated, Refusal> {
    let catalog = catalog();
    let cards: Vec<Card> = serde_json::from_value(Value::Array(cards)).unwrap();
    let ctx = Context::new(&catalog, &cards);
    let card = cards.iter().find(|c| c.id == top).unwrap();
    let translated = translate(&ctx, card)?;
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
