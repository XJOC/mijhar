//! The builder's shared cases (`frontend/src/features/builder/cases.json`)
//! and the Metabase questions written beside them
//! (`tests/fixtures/builder-cases`), for the tests that put the two side by
//! side: one on definitions, one on the rows each SQL returns.

use std::collections::HashMap;

use bi_engine::template::{VarKind, Variable};
use bi_store::builder::BuilderDef;
use bi_store::json_fields::FilterKind;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::mbql::catalog::Catalog;
use crate::mbql::{Param, ParamKind, Translated};

use super::super::testing::{TOP, card, translate_in};

const CASES: &str = include_str!("../../../../../../frontend/src/features/builder/cases.json");
const QUESTIONS: &str = include_str!("../../../../tests/fixtures/builder-cases/questions.json");
const FIELDS: &str = include_str!("../../../../tests/fixtures/builder-cases/fields.json");
const TABLES: &str = include_str!("../../../../tests/fixtures/builder-cases/tables.json");

#[derive(Debug, Deserialize)]
pub(in crate::mbql::write) struct CaseFilter {
    pub(in crate::mbql::write) name: String,
    pub(in crate::mbql::write) kind: String,
}

/// One entry of `cases.json`: a definition and the SQL written for it.
#[derive(Debug, Deserialize)]
pub(in crate::mbql::write) struct Case {
    pub(in crate::mbql::write) name: String,
    #[serde(default)]
    pub(in crate::mbql::write) filters: Vec<CaseFilter>,
    pub(in crate::mbql::write) def: BuilderDef,
    pub(in crate::mbql::write) sql: String,
}

#[derive(Debug, Deserialize)]
struct ParamSpec {
    name: String,
    kind: String,
    target: Value,
}

fn truth() -> bool {
    true
}

/// A Metabase question that stands beside a case, with the values to fill
/// the case's filters with.
#[derive(Debug, Deserialize)]
pub(in crate::mbql::write) struct Entry {
    pub(in crate::mbql::write) case: String,
    stages: Vec<Value>,
    #[serde(default)]
    params: Vec<ParamSpec>,
    /// One list of values per filter of the case, in its order.
    pub(in crate::mbql::write) fill: Option<Vec<Vec<String>>>,
    /// One per variable of the translated SQL, where its variables do not
    /// line up with the case's (a range with only one end given).
    pub(in crate::mbql::write) fill_translated: Option<Vec<Vec<String>>>,
    /// `false` where the translator cannot write the case's definition.
    #[serde(default = "truth", rename = "def")]
    pub(in crate::mbql::write) same_definition: bool,
}

pub(in crate::mbql::write) fn cases() -> Vec<Case> {
    serde_json::from_str(CASES).unwrap()
}

pub(in crate::mbql::write) fn entries() -> Vec<Entry> {
    serde_json::from_str(QUESTIONS).unwrap()
}

fn catalog() -> Catalog {
    Catalog::from_json(
        serde_json::from_str(FIELDS).unwrap(),
        serde_json::from_str(TABLES).unwrap(),
    )
}

/// The question translated, with the filters of its dashboard mapped to it.
pub(in crate::mbql::write) fn translate(entry: &Entry) -> Translated {
    let params: Vec<Param> = entry
        .params
        .iter()
        .map(|spec| {
            let kind = match spec.kind.as_str() {
                "range" => ParamKind::Range,
                "month" => ParamKind::Month,
                _ => ParamKind::Text,
            };
            let (id, label) = (format!("id-{}", spec.name), format!("Label {}", spec.name));
            Param::new(&id, &spec.name, &label, kind, &spec.target).unwrap()
        })
        .collect();
    let cards = vec![card(TOP, entry.stages.clone())];
    translate_in(&catalog(), cards, TOP, &params)
        .unwrap_or_else(|e| panic!("{}: not translated: {e}", entry.case))
}

/// A filter's values for a run, with what the template needs to read them.
pub(in crate::mbql::write) struct Given {
    name: String,
    kind: VarKind,
    multiple: bool,
    values: Vec<String>,
}

impl Given {
    pub(in crate::mbql::write) fn variable(&self) -> Variable<'_> {
        Variable {
            name: &self.name,
            kind: self.kind,
            multiple: self.multiple,
            values: &self.values,
        }
    }
}

/// The case's filters, each with the values it is given, or none.
pub(in crate::mbql::write) fn case_filters(
    case: &Case,
    fill: Option<&[Vec<String>]>,
) -> Vec<Given> {
    case.filters
        .iter()
        .enumerate()
        .map(|(index, filter)| {
            let kind = match filter.kind.as_str() {
                "number" => VarKind::Number,
                "date" => VarKind::Date,
                _ => VarKind::Text,
            };
            let values = match fill {
                None => Vec::new(),
                Some(fill) => fill
                    .get(index)
                    .cloned()
                    .unwrap_or_else(|| default_values(kind)),
            };
            Given {
                multiple: case.sql.contains(&format!("IN ({{{{{}}}}})", filter.name)),
                name: filter.name.clone(),
                kind,
                values,
            }
        })
        .collect()
}

fn default_values(kind: VarKind) -> Vec<String> {
    let one = match kind {
        VarKind::Text => "Riyadh",
        VarKind::Number => "5",
        VarKind::Date => "2024-02-01",
    };
    vec![one.to_owned()]
}

/// The translated SQL's variables, each with the values it is given, or none.
pub(in crate::mbql::write) fn translated_filters(
    translated: &Translated,
    fill: Option<&[Vec<String>]>,
) -> Vec<Given> {
    translated
        .variables
        .iter()
        .enumerate()
        .map(|(index, variable)| {
            let kind = match variable.kind {
                FilterKind::Text => VarKind::Text,
                FilterKind::Number => VarKind::Number,
                FilterKind::Date => VarKind::Date,
            };
            let values = match fill {
                None => Vec::new(),
                Some(fill) => fill.get(index).cloned().unwrap_or_default(),
            };
            Given {
                name: variable.name.clone(),
                kind,
                multiple: variable.multiple,
                values,
            }
        })
        .collect()
}

/// A definition in the form two definitions can be compared in when they
/// write the same SQL for different reasons:
///
/// * result names are positions, since Metabase names a count `count` and
///   the case calls it `v`;
/// * a sort that is each breakdown ascending is no sort, since that is what
///   a summary without an order gets;
/// * every column of the base table is an empty list of columns;
/// * a number is its value, so `10.50` and `10.5` are one;
/// * conditions on fixed values come before the ones that dashboard filters
///   fill, which is where the generator puts them, and the filters are
///   named by their order, since the translator names the two ends of a
///   range after the filter and the case calls them `from` and `to`.
pub(in crate::mbql::write) fn canonical(def: &BuilderDef) -> Value {
    let mut v = serde_json::to_value(def).unwrap();
    rename_results(&mut v);
    drop_default_sort(&mut v);
    drop_all_columns(&mut v);
    order_conditions(&mut v);
    v
}

fn rename_results(v: &mut Value) {
    let mut renames: HashMap<String, String> = HashMap::new();
    for (list, prefix) in [("breakdowns", "b"), ("measures", "m")] {
        for (index, item) in v[list].as_array_mut().unwrap().iter_mut().enumerate() {
            let new = format!("{prefix}{index}");
            let old = item["as"].as_str().unwrap().to_owned();
            renames.insert(old, new.clone());
            item["as"] = json!(new);
        }
    }
    for sort in v["sort"].as_array_mut().unwrap() {
        if let Some(result) = sort["by"].get_mut("result") {
            let new = renames[result.as_str().unwrap()].clone();
            *result = json!(new);
        }
    }
}

fn drop_default_sort(v: &mut Value) {
    let default: Vec<Value> = v["breakdowns"]
        .as_array()
        .unwrap()
        .iter()
        .map(|b| json!({"by": {"result": b["as"]}, "dir": "asc"}))
        .collect();
    if v["sort"].as_array().unwrap() == &default {
        v["sort"] = json!([]);
    }
}

fn drop_all_columns(v: &mut Value) {
    let fields: Vec<Value> = serde_json::from_str(FIELDS).unwrap();
    let table = v["table"].as_str().unwrap();
    let all: Vec<Value> = fields
        .iter()
        .filter(|f| f["table"]["name"] == table)
        .map(|f| json!({"table": table, "name": f["name"]}))
        .collect();
    if v["columns"].as_array().unwrap() == &all {
        v["columns"] = json!([]);
    }
}

const FILTER_OPS: [&str; 3] = ["filter", "filter_range", "filter_month"];
const NUMBER_OPS: [&str; 7] = ["eq", "ne", "gt", "gte", "lt", "lte", "between"];

fn order_conditions(v: &mut Value) {
    let all = v["conditions"].as_array().unwrap().clone();
    let (filters, mut fixed): (Vec<Value>, Vec<Value>) = all
        .into_iter()
        .partition(|c| FILTER_OPS.contains(&c["op"].as_str().unwrap()));
    for condition in &mut fixed {
        if NUMBER_OPS.contains(&condition["op"].as_str().unwrap()) {
            for value in condition["values"].as_array_mut().unwrap() {
                *value = json!(number(value.as_str().unwrap()));
            }
        }
    }
    let mut names: Vec<String> = Vec::new();
    let mut filters = filters;
    for condition in &mut filters {
        for key in ["filter", "from", "to"] {
            let Some(name) = condition
                .get(key)
                .and_then(Value::as_str)
                .map(str::to_owned)
            else {
                continue;
            };
            let at = names.iter().position(|n| *n == name).unwrap_or_else(|| {
                names.push(name);
                names.len() - 1
            });
            condition[key] = json!(format!("f{at}"));
        }
    }
    fixed.extend(filters);
    v["conditions"] = Value::Array(fixed);
}

/// A number without the zeros after its point that do not change it.
fn number(text: &str) -> String {
    if text.contains('.') {
        text.trim_end_matches('0').trim_end_matches('.').to_owned()
    } else {
        text.to_owned()
    }
}
