use sqlx::{Connection, FromRow, SqliteConnection, SqliteExecutor};

use super::{MAX_ENTRIES, Meaning, Model, ModelQuestion, ModelStep, Operation, encode_definition};
use crate::widget_rules::not_blank;
use crate::{StoreError, json_fields};

#[derive(FromRow)]
struct DerivedRow {
    id: i64,
    model_id: i64,
    folder_id: i64,
    name: String,
    step_json: String,
}

impl DerivedRow {
    fn decode(self) -> Result<ModelQuestion, StoreError> {
        Ok(ModelQuestion {
            id: self.id,
            model_id: self.model_id,
            folder_id: self.folder_id,
            name: self.name,
            step: json_fields::decode(&self.step_json)?,
        })
    }
}

/// The saved reference alone grants no access to the model or its source.
pub async fn derived<'e>(
    db: impl SqliteExecutor<'e>,
    id: i64,
) -> Result<ModelQuestion, StoreError> {
    sqlx::query_as::<_, DerivedRow>("SELECT * FROM model_questions WHERE id = ?")
        .bind(id)
        .fetch_one(db)
        .await?
        .decode()
}

/// Review must include every destination, even for a currently stopped model.
pub async fn derived_for_model<'e>(
    db: impl SqliteExecutor<'e>,
    model_id: i64,
) -> Result<Vec<ModelQuestion>, StoreError> {
    let rows = sqlx::query_as::<_, DerivedRow>(
        "SELECT * FROM model_questions WHERE model_id = ? ORDER BY id LIMIT ?",
    )
    .bind(model_id)
    .bind(MAX_ENTRIES + 1)
    .fetch_all(db)
    .await?;
    if rows.len() > MAX_ENTRIES as usize {
        return Err(StoreError::InvalidInput);
    }
    rows.into_iter().map(DerivedRow::decode).collect()
}

fn valid_step(model: &Model, step: &ModelStep) -> bool {
    let fields = &model.definition.fields;
    let resolve = |key: &str| fields.iter().find(|field| field.key == key);
    let aggregate = match (step.operation, step.field.as_deref()) {
        (Operation::Count, None) => true,
        (Operation::Sum, Some(key)) => resolve(key)
            .is_some_and(|field| matches!(field.meaning, Meaning::Quantity | Meaning::Money)),
        _ => false,
    };
    let filter = match (step.filter_field.as_deref(), step.filter_value.as_deref()) {
        (None, None) => true,
        (Some(key), Some(value)) => {
            resolve(key).is_some()
                && not_blank(value)
                && value.chars().count() <= 500
                && !value.contains(char::is_control)
        }
        _ => false,
    };
    aggregate && filter
}

/// The projection may have changed while the author was choosing fields.
/// Match the reviewed model revision before accepting any of its keys.
pub async fn create_derived_in(
    conn: &mut SqliteConnection,
    model_id: i64,
    revision: i64,
    folder_id: i64,
    name: &str,
    step: &ModelStep,
) -> Result<ModelQuestion, StoreError> {
    if !not_blank(name) || name.chars().count() > 500 || name.contains(char::is_control) {
        return Err(StoreError::InvalidInput);
    }
    let mut tx = conn.begin().await?;
    let model = super::model(&mut *tx, model_id).await?;
    if !model.active || model.revision != revision {
        return Err(StoreError::Conflict);
    }
    if !valid_step(&model, step) {
        return Err(StoreError::InvalidInput);
    }
    let saved = sqlx::query_as::<_, DerivedRow>(
        "INSERT INTO model_questions (model_id, folder_id, name, step_json)
         SELECT ?1, ?2, ?3, ?4 WHERE (SELECT count(*) FROM model_questions WHERE model_id = ?1) < ?5
         RETURNING *",
    )
    .bind(model_id)
    .bind(folder_id)
    .bind(name)
    .bind(encode_definition(step)?)
    .bind(MAX_ENTRIES)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::Conflict)?
    .decode()?;
    tx.commit().await?;
    Ok(saved)
}
