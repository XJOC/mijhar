//! The allowlist of `scripts/metabase-export.jq`, rule for rule: what the
//! owner wrote in Metabase is kept and what describes the data is dropped.
//! `tests/fetch_parity.rs` compares both on the same responses, so a rule
//! changes in the two places or the test fails.
//!
//! A key is kept only when present and never added as null: the import gives
//! some missing fields a default but rejects null for them. Errors name the
//! JSON type only, never a value.

use serde_json::{Map, Value, json};

/// A response that is not shaped as Metabase shapes it.
#[derive(Debug, thiserror::Error)]
#[error("{0}")]
pub struct Shape(pub(super) String);

pub(super) type Filtered = Result<Value, Shape>;

pub(super) fn wrong(expected: &str, got: &Value) -> Shape {
    let kind = match got {
        Value::Null => "null",
        Value::Bool(_) => "a boolean",
        Value::Number(_) => "a number",
        Value::String(_) => "a string",
        Value::Array(_) => "an array",
        Value::Object(_) => "an object",
    };
    Shape(format!("expected {expected}, got {kind}"))
}

/// Keeps the listed keys of an object. A scalar or null passes as it is, and
/// an array where an object belongs is refused instead of kept whole.
pub(super) fn keep(value: Value, keys: &[&str]) -> Filtered {
    match value {
        Value::Object(mut map) => {
            map.retain(|key, _| keys.contains(&key.as_str()));
            Ok(Value::Object(map))
        }
        array @ Value::Array(_) => Err(wrong("an object", &array)),
        other => Ok(other),
    }
}

pub(super) fn each(value: Value, f: impl Fn(Value) -> Filtered) -> Filtered {
    match value {
        Value::Array(items) => Ok(Value::Array(
            items.into_iter().map(f).collect::<Result<_, _>>()?,
        )),
        other => Err(wrong("an array", &other)),
    }
}

/// Runs `f` on each value of an object keyed by names, such as column or
/// series names. Null passes as it is.
fn each_value(value: Value, f: impl Fn(Value) -> Filtered) -> Filtered {
    match value {
        Value::Object(map) => {
            let mut out = Map::new();
            for (name, value) in map {
                out.insert(name, f(value)?);
            }
            Ok(Value::Object(out))
        }
        Value::Null => Ok(Value::Null),
        other => Err(wrong("an object", &other)),
    }
}

/// Runs `f` on the value of `key` when `value` is an object that has it.
pub(super) fn edit(
    value: &mut Value,
    key: &str,
    f: impl FnOnce(Value) -> Filtered,
) -> Result<(), Shape> {
    if let Some(slot) = value.as_object_mut().and_then(|map| map.get_mut(key)) {
        *slot = f(slot.take())?;
    }
    Ok(())
}

/// What describes the data, which a builder question carries inside its
/// definition: the column statistics of its source or of a stage's result.
const DATA_KEYS: [&str; 5] = [
    "result_metadata",
    "source-metadata",
    "lib/stage-metadata",
    "fingerprint",
    "has_field_values",
];

fn drop_data(value: Value) -> Value {
    match value {
        Value::Object(map) => Value::Object(
            map.into_iter()
                .filter(|(key, _)| !DATA_KEYS.contains(&key.as_str()))
                .map(|(key, value)| (key, drop_data(value)))
                .collect(),
        ),
        Value::Array(items) => Value::Array(items.into_iter().map(drop_data).collect()),
        other => other,
    }
}

/// `default` stays out: it holds a value someone typed.
fn template_tags(value: Value) -> Filtered {
    if !value.is_object() {
        return Err(wrong("template-tags to be an object", &value));
    }
    each_value(value, |tag| {
        keep(
            tag,
            &[
                "type",
                "display-name",
                "widget-type",
                "dimension",
                "required",
                "alias",
            ],
        )
    })
}

/// A builder question is kept whole, as an MBQL 5 stage or as the older
/// inner query: the translator needs every clause.
fn dataset_query(value: Value) -> Filtered {
    let mut query = keep(value, &["type", "database", "native", "query", "stages"])?;
    edit(&mut query, "native", |native| {
        let mut native = keep(native, &["query", "template-tags"])?;
        edit(&mut native, "template-tags", template_tags)?;
        Ok(native)
    })?;
    edit(&mut query, "query", |inner| Ok(drop_data(inner)))?;
    edit(&mut query, "stages", |stages| each(stages, stage))?;
    Ok(query)
}

fn stage(value: Value) -> Filtered {
    if value.get("lib/type") == Some(&json!("mbql.stage/mbql")) {
        return Ok(drop_data(value));
    }
    let mut stage = keep(value, &["lib/type", "native", "template-tags"])?;
    edit(&mut stage, "template-tags", template_tags)?;
    Ok(stage)
}

/// The chart settings the import reads. `column_settings` is kept whole: its
/// keys name columns and its values are formatting options.
fn card_settings(value: Value) -> Filtered {
    let mut settings = keep(
        value,
        &[
            "graph.dimensions",
            "graph.metrics",
            "pie.dimension",
            "pie.metric",
            "scalar.field",
            "stackable.stack_type",
            "graph.show_goal",
            "graph.goal_value",
            "funnel.dimension",
            "funnel.metric",
            "funnel.type",
            "gauge.segments",
            "progress.goal",
            "scalar.comparisons",
            "scalar.switch_positive_negative",
            "column_settings",
            "series_settings",
        ],
    )?;
    edit(&mut settings, "series_settings", |series| {
        each_value(series, |one| keep(one, &["display", "axis"]))
    })?;
    Ok(settings)
}

fn collection_name(value: Value) -> Filtered {
    keep(value, &["name"])
}

pub(super) fn card(value: Value) -> Filtered {
    let mut card = keep(
        value,
        &[
            "id",
            "name",
            "display",
            "type",
            "dataset",
            "database_id",
            "collection_id",
            "collection",
            "dataset_query",
            "visualization_settings",
        ],
    )?;
    edit(&mut card, "collection", collection_name)?;
    edit(&mut card, "dataset_query", dataset_query)?;
    edit(&mut card, "visualization_settings", card_settings)?;
    Ok(card)
}

fn click_behavior(value: Value) -> Filtered {
    keep(value, &["type", "linkType", "targetId", "parameterMapping"])
}

/// What a click on one column of a table does is set under that column's
/// settings. Columns without a click behavior are left out.
fn column_clicks(value: Value) -> Filtered {
    let kept = each_value(value, |column| {
        let mut column = keep(column, &["click_behavior"])?;
        edit(&mut column, "click_behavior", click_behavior)?;
        Ok(column)
    })?;
    Ok(match kept {
        Value::Object(mut map) => {
            map.retain(|_, column| column.as_object().is_some_and(|o| !o.is_empty()));
            Value::Object(map)
        }
        other => other,
    })
}

/// A dashboard card's own settings: the text of a text or heading card, the
/// target of a link card, a title of its own and what a click does.
fn dashcard_settings(value: Value) -> Filtered {
    let mut settings = keep(
        value,
        &[
            "text",
            "virtual_card",
            "link",
            "card.title",
            "click_behavior",
            "column_settings",
        ],
    )?;
    edit(&mut settings, "virtual_card", |v| keep(v, &["display"]))?;
    edit(&mut settings, "click_behavior", click_behavior)?;
    edit(&mut settings, "column_settings", column_clicks)?;
    Ok(settings)
}

fn dashcard(value: Value) -> Filtered {
    let mut dashcard = keep(
        value,
        &[
            "card_id",
            "card",
            "row",
            "col",
            "size_x",
            "size_y",
            "sizeX",
            "sizeY",
            "dashboard_tab_id",
            "parameter_mappings",
            "visualization_settings",
            "series",
        ],
    )?;
    edit(&mut dashcard, "card", card)?;
    edit(&mut dashcard, "parameter_mappings", |v| {
        each(v, |m| keep(m, &["parameter_id", "card_id", "target"]))
    })?;
    edit(&mut dashcard, "visualization_settings", dashcard_settings)?;
    edit(&mut dashcard, "series", |v| each(v, |s| keep(s, &["id"])))?;
    Ok(dashcard)
}

fn parameter(value: Value) -> Filtered {
    keep(
        value,
        &[
            "id",
            "name",
            "type",
            "slug",
            "sectionId",
            "default",
            "values_source_type",
            "values_source_config",
            "values_query_type",
            "filteringParameters",
            "isMultiSelect",
        ],
    )
}

/// The public link's UUID is never kept: it opens the dashboard's data on the
/// old server, so only the fact that one existed stays.
pub(super) fn dashboard(value: Value) -> Filtered {
    if !value.is_object() {
        return Err(wrong("a dashboard object", &value));
    }
    let linked = value
        .get("public_uuid")
        .and_then(Value::as_str)
        .is_some_and(|uuid| !uuid.is_empty());
    let embedding = value.get("enable_embedding") == Some(&Value::Bool(true));
    let mut kept = keep(
        value,
        &[
            "id",
            "name",
            "description",
            "collection_id",
            "collection",
            "parameters",
            "dashcards",
            "ordered_cards",
            "tabs",
        ],
    )?;
    edit(&mut kept, "collection", collection_name)?;
    edit(&mut kept, "parameters", |v| each(v, parameter))?;
    edit(&mut kept, "dashcards", |v| each(v, dashcard))?;
    edit(&mut kept, "ordered_cards", |v| each(v, dashcard))?;
    edit(&mut kept, "tabs", |v| {
        each(v, |tab| keep(tab, &["id", "name", "position"]))
    })?;
    if let Some(map) = kept.as_object_mut() {
        map.insert("has_public_link".to_owned(), Value::Bool(linked));
        map.insert("enable_embedding".to_owned(), Value::Bool(embedding));
    }
    Ok(kept)
}
