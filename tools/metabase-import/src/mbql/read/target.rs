//! Where a dashboard filter is mapped on a builder question:
//! `["dimension", ["field", <id or name>, {options}], {"stage-number": n}]`.
//! The id comes before the options here, unlike inside a stage.

use serde_json::{Map, Value, json};

use super::expr::field;
use crate::mbql::ast::FieldRef;
use crate::mbql::refusal::Refusal;

/// The stage the filter applies to, and the column.
pub(crate) fn mapping(target: &Value) -> Result<(usize, FieldRef), Refusal> {
    let bad = || {
        Refusal::shape(
            "parameter mapping",
            "[\"dimension\", [\"field\", ...], {...}]",
        )
    };
    let items = target.as_array().ok_or_else(bad)?;
    if items.first().and_then(Value::as_str) != Some("dimension") {
        return Err(bad());
    }
    let column = items.get(1).and_then(Value::as_array).ok_or_else(bad)?;
    if column.first().and_then(Value::as_str) != Some("field") {
        return Err(bad());
    }
    let (id, options) = match (column.get(1), column.get(2)) {
        (Some(id @ (Value::Number(_) | Value::String(_))), None | Some(Value::Null)) => {
            (id, Value::Object(Map::new()))
        }
        (Some(id @ (Value::Number(_) | Value::String(_))), Some(options @ Value::Object(_))) => {
            (id, options.clone())
        }
        _ => return Err(bad()),
    };
    let stage = match items.get(2) {
        None => 0,
        Some(Value::Object(extra)) => stage_number(extra)?,
        Some(_) => return Err(bad()),
    };
    Ok((stage, field(&json!(["field", options, id]))?))
}

fn stage_number(extra: &Map<String, Value>) -> Result<usize, Refusal> {
    if let Some(key) = extra.keys().find(|key| *key != "stage-number") {
        return Err(Refusal::Key {
            place: "parameter mapping",
            key: key.clone(),
        });
    }
    match extra.get("stage-number") {
        None => Ok(0),
        Some(number) => {
            number
                .as_u64()
                .and_then(|n| usize::try_from(n).ok())
                .ok_or(Refusal::Cannot(
                    "a parameter mapping to a stage counted from the end",
                ))
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::mbql::ast::{FieldTarget, Via};

    #[test]
    fn a_column_mapped_directly_through_a_foreign_key_or_by_name() {
        let direct = json!(["dimension", ["field", 31, {"base-type": "type/DateTime"}],
                            {"stage-number": 0}]);
        let (stage, field) = mapping(&direct).unwrap();
        assert_eq!((stage, field.target), (0, FieldTarget::Id(31)));

        let via = json!(["dimension", ["field", 5, {"base-type": "type/Text", "source-field": 40}],
                         {"stage-number": 0}]);
        let (_, field) = mapping(&via).unwrap();
        assert_eq!(
            field.via,
            Some(Via {
                field: 40,
                join_alias: None
            })
        );

        let named = json!(["dimension", ["field", "created_at", {"base-type": "type/Date"}],
                           {"stage-number": 1}]);
        let (stage, field) = mapping(&named).unwrap();
        assert_eq!(
            (stage, field.target),
            (1, FieldTarget::Name("created_at".to_owned()))
        );

        let joined =
            json!(["dimension", ["field", 9, {"base-type": "type/Text", "join-alias": "P"}]]);
        let (stage, field) = mapping(&joined).unwrap();
        assert_eq!((stage, field.join_alias.as_deref()), (0, Some("P")));
    }

    #[test]
    fn other_shapes_are_refused() {
        for target in [
            json!(["variable", ["template-tag", "x"]]),
            json!(["dimension", ["template-tag", "x"]]),
            json!(["dimension", ["field", 1, {}], {"stage-number": -1}]),
            json!(["dimension", ["field", 1, {}], {"stage-number": 0, "other": 1}]),
            json!(["dimension", ["field", 1, {"surprise": true}]]),
            json!(["dimension", ["field", 1, {}], 3]),
            json!(null),
        ] {
            assert!(mapping(&target).is_err(), "{target}");
        }
        let binned = json!(["dimension", ["field", 1, {"binning": {"strategy": "default"}}]]);
        assert_eq!(
            mapping(&binned),
            Err(Refusal::Unsupported("binning".to_owned()))
        );
    }
}
