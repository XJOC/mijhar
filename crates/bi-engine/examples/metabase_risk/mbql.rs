//! Reads the clauses of a Metabase builder question from the JSON the
//! export keeps, in both shapes Metabase has used: MBQL 5 lists the stages
//! under `stages`, and the older shape nests each stage in the next one's
//! `source-query` under `query`.

use std::collections::BTreeMap;

use serde_json::{Map, Value};

use crate::parity::add_one;

pub(crate) type Stage = Map<String, Value>;

/// What the export drops from a definition. A raw export still holds them,
/// and skipping them makes it read the same as a filtered one.
const DROPPED: [&str; 3] = ["lib/stage-metadata", "source-metadata", "result_metadata"];

/// Clauses that name a column, an expression, an aggregation or a value:
/// they end a branch and are not counted as operators.
const REFERENCES: [&str; 4] = ["field", "expression", "aggregation", "value"];

/// Wrappers that name an aggregation in the older shape.
const NAMING: [&str; 2] = ["aggregation-options", "named"];

/// Stage keys the census reads, and what the export drops. Keys ending in
/// `-idents` are Metabase's bookkeeping in the older shape.
const KNOWN_KEYS: [&str; 15] = [
    "lib/type",
    "source-table",
    "source-card",
    "source-query",
    "joins",
    "filters",
    "filter",
    "aggregation",
    "breakout",
    "expressions",
    "order-by",
    "limit",
    "fields",
    "lib/stage-metadata",
    "source-metadata",
];

/// Where a stage reads from. The tables a question reads are counted from
/// every `source-table` in it, so a table's id is not kept here.
#[derive(Clone, Copy)]
pub(crate) enum Source {
    Table,
    Card(i64),
    Other,
}

pub(crate) struct Join<'a> {
    pub(crate) strategy: &'a str,
    pub(crate) source: Source,
    /// The join reads more than one stage of its own.
    pub(crate) nested: bool,
}

/// How a breakout groups rows.
pub(crate) enum Bucket<'a> {
    Unit(&'a str),
    Binned,
    Plain,
}

/// A column reference: `["field", 123, {...}]`, or MBQL 5's
/// `["field", {...}, 123]`. A column named instead of numbered has no id.
pub(crate) struct FieldRef<'a> {
    pub(crate) id: Option<i64>,
    pub(crate) options: Option<&'a Map<String, Value>>,
}

/// A builder question's stages, the one it starts from first.
pub(crate) fn stages(query: &Value) -> Vec<&Stage> {
    let listed = query.get("stages").and_then(Value::as_array);
    if let Some(list) = listed.filter(|list| !list.is_empty()) {
        return list.iter().filter_map(Value::as_object).collect();
    }
    let mut nested = Vec::new();
    let mut inner = query.get("query");
    while let Some(stage) = inner.and_then(Value::as_object) {
        nested.push(stage);
        inner = stage.get("source-query");
    }
    nested.reverse();
    nested
}

/// A table, or a question named by `source-card` or, in the older shape,
/// as `"card__123"`.
pub(crate) fn source(stage: &Stage) -> Source {
    if let Some(id) = stage.get("source-card").and_then(Value::as_i64) {
        return Source::Card(id);
    }
    match stage.get("source-table") {
        Some(Value::String(table)) => table
            .strip_prefix("card__")
            .and_then(|id| id.parse().ok())
            .map_or(Source::Other, Source::Card),
        Some(table) if table.is_i64() => Source::Table,
        Some(_) => Source::Other,
        None => Source::Other,
    }
}

/// A stage's joins. MBQL 5 gives a join stages of its own; the older shape
/// puts the source on the join itself. Metabase joins left by default.
pub(crate) fn joins(stage: &Stage) -> Vec<Join<'_>> {
    let Some(list) = stage.get("joins").and_then(Value::as_array) else {
        return Vec::new();
    };
    list.iter()
        .filter_map(Value::as_object)
        .map(|join| {
            let own = join.get("stages").and_then(Value::as_array);
            let first = own.and_then(|s| s.first()).and_then(Value::as_object);
            Join {
                strategy: join
                    .get("strategy")
                    .and_then(Value::as_str)
                    .unwrap_or("left-join"),
                source: source(first.unwrap_or(join)),
                nested: own.is_some_and(|s| s.len() > 1) || join.contains_key("source-query"),
            }
        })
        .collect()
}

/// The clauses under `key`: a list in either shape, or the older shape's
/// expressions by name.
pub(crate) fn listed<'a>(stage: &'a Stage, key: &str) -> Vec<&'a Value> {
    match stage.get(key) {
        Some(Value::Array(list)) => list.iter().collect(),
        Some(Value::Object(named)) => named.values().collect(),
        _ => Vec::new(),
    }
}

/// The filter clauses: a list under `filters` in MBQL 5, one clause under
/// `filter` in the older shape.
pub(crate) fn filters(stage: &Stage) -> Vec<&Value> {
    let mut clauses = listed(stage, "filters");
    clauses.extend(stage.get("filter"));
    clauses
}

/// Whether the stage has a non-empty `key`.
pub(crate) fn has(stage: &Stage, key: &str) -> bool {
    stage
        .get(key)
        .is_some_and(|v| !v.is_null() && v.as_array().is_none_or(|l| !l.is_empty()))
}

/// The stage keys this census does not know.
pub(crate) fn unknown_keys(stage: &Stage) -> impl Iterator<Item = &str> {
    stage
        .keys()
        .map(String::as_str)
        .filter(|key| !KNOWN_KEYS.contains(key) && !key.ends_with("-idents"))
}

/// Counts each operator in a clause tree: the first item of every array
/// that names one. References and values end a branch.
pub(crate) fn count_operators(clause: &Value, counts: &mut BTreeMap<String, usize>) {
    let Value::Array(items) = clause else {
        return;
    };
    let mut args = &items[..];
    if let Some((Value::String(op), rest)) = items.split_first() {
        if REFERENCES.contains(&op.as_str()) {
            return;
        }
        if !NAMING.contains(&op.as_str()) {
            add_one(counts, op);
        }
        args = rest;
    }
    for arg in args {
        count_operators(arg, counts);
    }
}

/// The operator of an aggregation, past the wrappers that name it:
/// `["aggregation-options", clause, {...}]` and `["named", clause, "name"]`.
pub(crate) fn aggregation_operator(clause: &Value) -> Option<&str> {
    let items = clause.as_array()?;
    let op = items.first()?.as_str()?;
    if NAMING.contains(&op) {
        return aggregation_operator(items.get(1)?);
    }
    Some(op)
}

pub(crate) fn field_ref(value: &Value) -> Option<FieldRef<'_>> {
    let items = value.as_array()?;
    if items.first()?.as_str()? != "field" {
        return None;
    }
    let args = || items.iter().skip(1).take(2);
    Some(FieldRef {
        id: args().find_map(Value::as_i64),
        options: args().find_map(Value::as_object),
    })
}

pub(crate) fn bucket(breakout: &Value) -> Bucket<'_> {
    match field_ref(breakout).and_then(|f| f.options) {
        Some(options) if options.contains_key("binning") => Bucket::Binned,
        Some(options) => options
            .get("temporal-unit")
            .and_then(Value::as_str)
            .map_or(Bucket::Plain, Bucket::Unit),
        None => Bucket::Plain,
    }
}

/// Calls `visit` on `value` and on every array and object inside it,
/// skipping what the export drops.
pub(crate) fn each_node<'a, F: FnMut(&'a Value)>(value: &'a Value, visit: &mut F) {
    visit(value);
    match value {
        Value::Array(items) => items.iter().for_each(|item| each_node(item, visit)),
        Value::Object(map) => map
            .iter()
            .filter(|(key, _)| !DROPPED.contains(&key.as_str()))
            .for_each(|(_, item)| each_node(item, visit)),
        _ => {}
    }
}
