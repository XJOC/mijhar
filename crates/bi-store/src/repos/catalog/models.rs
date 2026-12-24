use std::collections::HashSet;

use sqlx::{FromRow, SqliteConnection, SqliteExecutor};

use super::{MAX_ENTRIES, Meaning, Model, ModelDefinition, encode_definition};
use crate::widget_rules::not_blank;
use crate::{StoreError, json_fields};

#[derive(FromRow)]
struct ModelRow {
    id: i64,
    question_id: i64,
    project_id: i64,
    revision: i64,
    active: bool,
    definition_json: String,
}

impl ModelRow {
    fn decode(self) -> Result<Model, StoreError> {
        let definition = json_fields::decode(&self.definition_json)?;
        check_definition(&definition)?;
        Ok(Model {
            id: self.id,
            question_id: self.question_id,
            project_id: self.project_id,
            revision: self.revision,
            active: self.active,
            definition,
        })
    }
}

// The publisher checks the live schema, descriptions and field provenance.
// Stored keys must still be unambiguous when a consumer resolves them later.
fn check_definition(def: &ModelDefinition) -> Result<(), StoreError> {
    if !(1..=200).contains(&def.fields.len())
        || !not_blank(&def.name)
        || !not_blank(&def.grain)
        || !not_blank(&def.row_stamp)
    {
        return Err(StoreError::InvalidInput);
    }
    let mut keys = HashSet::new();
    let mut columns = HashSet::new();
    for field in &def.fields {
        let unit = field.unit.as_deref();
        let allowed = match field.meaning {
            Meaning::Quantity => unit.is_some_and(not_blank),
            Meaning::Money => matches!(unit, Some("riyal" | "halala")),
            Meaning::Identifier | Meaning::Dimension | Meaning::Date => unit.is_none(),
        };
        if !allowed
            || !not_blank(&field.key)
            || !not_blank(&field.column)
            || !not_blank(&field.stamp)
            || !not_blank(&field.data_type)
            || !keys.insert(&field.key)
            || !columns.insert(field.column.to_lowercase())
        {
            return Err(StoreError::InvalidInput);
        }
    }
    Ok(())
}

/// Includes stopped definitions for an administrator's review. The caller
/// must check activation and current source eligibility before execution.
pub async fn model<'e>(db: impl SqliteExecutor<'e>, id: i64) -> Result<Model, StoreError> {
    sqlx::query_as::<_, ModelRow>("SELECT * FROM catalog_live_models WHERE id = ?")
        .bind(id)
        .fetch_one(db)
        .await?
        .decode()
}

pub async fn model_for_question<'e>(
    db: impl SqliteExecutor<'e>,
    question_id: i64,
) -> Result<Option<Model>, StoreError> {
    sqlx::query_as::<_, ModelRow>("SELECT * FROM catalog_live_models WHERE question_id = ?")
        .bind(question_id)
        .fetch_optional(db)
        .await?
        .map(ModelRow::decode)
        .transpose()
}

pub async fn models<'e>(
    db: impl SqliteExecutor<'e>,
    project_id: i64,
) -> Result<Vec<Model>, StoreError> {
    let rows = sqlx::query_as::<_, ModelRow>(
        "SELECT * FROM catalog_live_models WHERE project_id = ? ORDER BY id LIMIT ?",
    )
    .bind(project_id)
    .bind(MAX_ENTRIES + 1)
    .fetch_all(db)
    .await?;
    if rows.len() > MAX_ENTRIES as usize {
        return Err(StoreError::InvalidInput);
    }
    rows.into_iter().map(ModelRow::decode).collect()
}

/// Use the writer transaction that rechecked the review and source. Revision
/// zero is insert-only. Restorable sources still reserve a place in the list.
pub async fn save_model_in(
    conn: &mut SqliteConnection,
    question_id: i64,
    project_id: i64,
    revision: i64,
    definition: &ModelDefinition,
) -> Result<Model, StoreError> {
    check_definition(definition)?;
    let json = encode_definition(definition)?;
    if !(0..i64::MAX).contains(&revision) {
        return Err(StoreError::InvalidInput);
    }
    sqlx::query_as::<_, ModelRow>(
        "INSERT INTO catalog_models (question_id, project_id, revision, definition_json)
         SELECT q.id, p.id, ?3 + 1, ?4 FROM questions q
         JOIN projects p ON p.id = q.project_id
         LEFT JOIN catalog_models m ON m.question_id = q.id
         WHERE q.id = ?1 AND p.id = ?2 AND p.is_active = 1 AND p.kind = 'mysql'
           AND q.folder_id IS NOT NULL AND q.builder_json IS NOT NULL
           AND q.rows_sql IS NULL AND q.sql_query <> ''
           AND ((m.id IS NULL AND ?3 = 0 AND
                (SELECT count(*) FROM catalog_models
                 WHERE project_id = ?2 AND question_id IS NOT NULL) < ?5)
                OR (m.project_id = ?2 AND m.revision = ?3))
         ON CONFLICT(question_id) DO UPDATE
         SET revision = excluded.revision, active = 1, definition_json = excluded.definition_json
         RETURNING *",
    )
    .bind(question_id)
    .bind(project_id)
    .bind(revision)
    .bind(json)
    .bind(MAX_ENTRIES)
    .fetch_optional(conn)
    .await?
    .ok_or(StoreError::Conflict)?
    .decode()
}

/// Withdrawing a model also withdraws its metrics in the same statement.
pub async fn stop_model_in(
    conn: &mut SqliteConnection,
    id: i64,
    revision: i64,
) -> Result<Model, StoreError> {
    sqlx::query_as::<_, ModelRow>(
        "UPDATE catalog_models SET active = 0, revision = revision + 1
         WHERE id = ? AND revision = ? AND active = 1 AND revision < ?
         RETURNING *",
    )
    .bind(id)
    .bind(revision)
    .bind(i64::MAX)
    .fetch_optional(conn)
    .await?
    .ok_or(StoreError::Conflict)?
    .decode()
}
