//! Bind only explicitly selected outputs. The draft cannot supply provenance.

use std::collections::HashSet;

use bi_store::repos::catalog::{Meaning, Model, ModelDefinition, ModelField};
use sha2::{Digest, Sha256};

use super::super::{FieldDraft, ModelDraft, source::Output};
use crate::auth::hex;
use crate::error::AppError;
use crate::routes::input::{not_blank, require};

const MAX_FIELDS: usize = 200;
const MAX_BYTES: usize = 64 * 1024;

pub(super) fn build(
    draft: &ModelDraft,
    current: Option<&Model>,
    row_stamp: &str,
    columns: &[Output],
) -> Result<ModelDefinition, AppError> {
    if current.map_or(0, |model| model.revision) != draft.revision
        || current.is_some_and(|model| {
            model.question_id != draft.question_id || model.project_id != draft.project_id
        })
    {
        return Err(AppError::Conflict);
    }
    require((1..=MAX_FIELDS).contains(&draft.fields.len()))?;
    require(text(&draft.name, 120) && text(&draft.description, 2000) && text(&draft.grain, 500))?;
    let old = current
        .map(|model| model.definition.fields.as_slice())
        .unwrap_or_default();
    let mut names = HashSet::new();
    let mut labels = HashSet::new();
    let mut fields = Vec::with_capacity(draft.fields.len());
    for field in &draft.fields {
        let output = columns
            .iter()
            .find(|output| output.name == field.column)
            .ok_or(AppError::InvalidInput)?;
        require(names.insert(output.name.to_lowercase()))?;
        require(labels.insert(field.label.trim().to_lowercase()))?;
        fields.push(bind(draft, field, old, output)?);
    }
    let keys: HashSet<_> = fields.iter().map(|field| field.key.as_str()).collect();
    require(
        keys.len() == fields.len() && old.iter().all(|field| keys.contains(field.key.as_str())),
    )?;
    let definition = ModelDefinition {
        name: draft.name.clone(),
        description: draft.description.clone(),
        grain: draft.grain.clone(),
        row_stamp: row_stamp.to_owned(),
        fields,
    };
    require(serde_json::to_vec(&definition).is_ok_and(|bytes| bytes.len() <= MAX_BYTES))?;
    Ok(definition)
}

fn bind(
    draft: &ModelDraft,
    field: &FieldDraft,
    old: &[ModelField],
    output: &Output,
) -> Result<ModelField, AppError> {
    require(text(&field.label, 120) && text(&field.description, 2000))?;
    require(compatible(field, &output.data_type))?;
    let key = match &field.key {
        Some(key) => {
            let previous = old
                .iter()
                .find(|f| f.key == *key)
                .ok_or(AppError::InvalidInput)?;
            // A replacement must still measure the same thing in the same unit.
            if previous.column != output.name
                || previous.data_type != output.data_type
                || previous.stamp != output.stamp
            {
                require(previous.meaning == field.meaning && previous.unit == field.unit)?;
            }
            key.clone()
        }
        None => {
            require(!old.iter().any(|f| f.column == output.name))?;
            // Both phases reconstruct the same new key without persisting a draft.
            // The revision prevents a removed binding from silently coming back.
            let identity = format!(
                "model-field/{}/{}/{}/{}",
                draft.project_id, draft.question_id, draft.revision, output.name
            );
            hex::encode(&Sha256::digest(identity.as_bytes()))
        }
    };
    Ok(ModelField {
        key,
        column: output.name.clone(),
        label: field.label.clone(),
        description: field.description.clone(),
        data_type: output.data_type.clone(),
        meaning: field.meaning,
        unit: field.unit.clone(),
        stamp: output.stamp.clone(),
    })
}

fn text(value: &str, max: usize) -> bool {
    not_blank(value) && value.chars().count() <= max && !value.contains(char::is_control)
}

fn compatible(field: &FieldDraft, kind: &str) -> bool {
    let integral = matches!(
        kind,
        "tinyint" | "smallint" | "mediumint" | "int" | "integer" | "bigint"
    );
    let exact = integral || matches!(kind, "decimal" | "numeric");
    let textual = matches!(
        kind,
        "char" | "varchar" | "tinytext" | "text" | "mediumtext" | "longtext" | "enum" | "set"
    );
    let unit = field.unit.as_deref();
    match field.meaning {
        Meaning::Identifier => unit.is_none() && (integral || textual),
        Meaning::Dimension => unit.is_none() && (integral || textual || kind == "year"),
        Meaning::Date => unit.is_none() && matches!(kind, "date" | "datetime" | "timestamp"),
        Meaning::Money => exact && matches!(unit, Some("riyal" | "halala")),
        Meaning::Quantity => {
            (exact || matches!(kind, "float" | "double" | "real"))
                && unit.is_some_and(|name| {
                    text(name, 64) && name.trim() == name && !matches!(name, "riyal" | "halala")
                })
        }
    }
}
