//! A selected scope grants browsing only. Absence never implies full access.

use std::collections::BTreeSet;
use std::marker::PhantomData;

use serde::de::{MapAccess, Visitor, value::MapAccessDeserializer};
use serde::{Deserialize, Deserializer, Serialize};
use sqlx::SqliteConnection;

use crate::StoreError;

const MAX_BYTES: usize = 64 * 1024;
const MAX_TABLES: usize = 64;
const MAX_COLUMNS: usize = 512;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Selection {
    pub project_id: i64,
    pub source_revision: i64,
    pub tables: Vec<SelectedTable>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SelectedTable {
    pub name: String,
    #[serde(deserialize_with = "objects")]
    pub columns: Vec<SelectedColumn>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SelectedColumn {
    pub name: String,
    pub column_type: String,
}

// Serde also accepts positional arrays for structs. Require named fields
// without going through a JSON value that would collapse duplicate keys.
struct Object<T>(T);

impl<'de, T: Deserialize<'de>> Deserialize<'de> for Object<T> {
    fn deserialize<D: Deserializer<'de>>(de: D) -> Result<Self, D::Error> {
        struct Named<T>(PhantomData<T>);

        impl<'de, T: Deserialize<'de>> Visitor<'de> for Named<T> {
            type Value = Object<T>;

            fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str("an object")
            }

            fn visit_map<M: MapAccess<'de>>(self, map: M) -> Result<Self::Value, M::Error> {
                T::deserialize(MapAccessDeserializer::new(map)).map(Object)
            }
        }

        de.deserialize_map(Named(PhantomData))
    }
}

fn objects<'de, D: Deserializer<'de>, T: Deserialize<'de>>(de: D) -> Result<Vec<T>, D::Error> {
    Ok(Vec::<Object<T>>::deserialize(de)?
        .into_iter()
        .map(|v| v.0)
        .collect())
}

#[derive(Deserialize)]
#[serde(transparent)]
struct Tables(#[serde(deserialize_with = "objects")] Vec<SelectedTable>);

/// Read the exact grant and its source identity in the caller's snapshot.
pub async fn selected_in(
    conn: &mut SqliteConnection,
    user_id: i64,
    project_id: i64,
) -> Result<Option<Selection>, StoreError> {
    let row = sqlx::query_as::<_, (i64, Option<String>)>(
        "SELECT fs.source_revision,
                CASE WHEN octet_length(sc.selection_json) <= ? THEN sc.selection_json END
         FROM users u
         JOIN user_roles ur ON ur.user_id = u.id
         JOIN roles r ON r.id = ur.role_id
         JOIN role_projects rp ON rp.role_id = r.id
         JOIN projects p ON p.id = rp.project_id
         JOIN field_sources fs ON fs.project_id = p.id
         JOIN role_field_scopes sc ON sc.role_id = r.id AND sc.project_id = p.id
         WHERE u.id = ? AND u.is_active = 1 AND r.is_admin = 0
           AND p.id = ? AND p.is_active = 1 AND p.kind = 'mysql'
           AND fs.suspended = 0 AND fs.source_revision > 0
           AND sc.mode = 'selected' AND rp.builder_only = 1",
    )
    .bind(MAX_BYTES as i64)
    .bind(user_id)
    .bind(project_id)
    .fetch_optional(conn)
    .await?;
    let Some((source_revision, json)) = row else {
        return Ok(None);
    };
    let json = json.ok_or(StoreError::InvalidInput)?;
    let Tables(tables) = serde_json::from_str(&json).map_err(|_| StoreError::InvalidInput)?;
    // SQLite already bounded the original encoded bytes.
    validate_fields(&tables)?;
    Ok(Some(Selection {
        project_id,
        source_revision,
        tables,
    }))
}

fn valid_text(value: &str) -> bool {
    !value.is_empty() && value != "*" && value.trim() == value && !value.contains(char::is_control)
}

/// Validate the stored shape and compact encoded size. The engine separately
/// proves exact identity and COLUMN_TYPE against the current catalog.
pub fn validate(tables: &[SelectedTable]) -> Result<(), StoreError> {
    validate_fields(tables)?;
    // A fixed slice bounds serialization even for oversized save requests.
    let mut buffer = vec![0; MAX_BYTES];
    serde_json::to_writer(buffer.as_mut_slice(), tables).map_err(|_| StoreError::InvalidInput)
}

fn validate_fields(tables: &[SelectedTable]) -> Result<(), StoreError> {
    if !(1..=MAX_TABLES).contains(&tables.len()) {
        return Err(StoreError::InvalidInput);
    }
    let mut remaining = MAX_COLUMNS;
    let mut names = BTreeSet::new();
    for table in tables {
        if !valid_text(&table.name) || !names.insert(&table.name) || table.columns.is_empty() {
            return Err(StoreError::InvalidInput);
        }
        remaining = remaining
            .checked_sub(table.columns.len())
            .ok_or(StoreError::InvalidInput)?;
        let mut columns = BTreeSet::new();
        for column in &table.columns {
            if !valid_text(&column.name)
                || !columns.insert(&column.name)
                || !valid_text(&column.column_type)
            {
                return Err(StoreError::InvalidInput);
            }
        }
    }
    Ok(())
}
