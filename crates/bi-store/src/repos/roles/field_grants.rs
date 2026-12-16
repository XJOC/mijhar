use std::collections::HashSet;
use std::hash::Hash;

use sqlx::{Sqlite, Transaction};

use super::{RoleDatabase, RoleFolder, RoleGrants};
use crate::error::{StoreError, invalid_reference};
use crate::json_fields;

// Reviews cover the set of roles as well as their access, even for empty roles.
pub(super) async fn advance_revision(tx: &mut Transaction<'_, Sqlite>) -> Result<(), StoreError> {
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(&mut **tx)
        .await?;
    Ok(())
}

// Compare complete grants, so a level change removes the old pair and adds the new one.
// Rewriting identical rows would cascade scopes and revoke assistant bindings.
fn changes<'a, T: Eq + Hash>(old: &'a [T], new: &'a [T]) -> (Vec<&'a T>, Vec<&'a T>) {
    let old: HashSet<_> = old.iter().collect();
    let new: HashSet<_> = new.iter().collect();
    (
        old.difference(&new).copied().collect(),
        new.difference(&old).copied().collect(),
    )
}

/// Called after the role write has acquired the SQLite write lock.
pub(super) async fn save(
    tx: &mut Transaction<'_, Sqlite>,
    id: i64,
    current: &RoleGrants,
    requested: &RoleGrants,
) -> Result<bool, StoreError> {
    let (removed, added) = changes(&current.databases, &requested.databases);
    let (lost, gained) = changes(&current.folders, &requested.folders);
    if removed.is_empty() && added.is_empty() && lost.is_empty() && gained.is_empty() {
        return Ok(false);
    }
    if !removed.is_empty() || !added.is_empty() {
        save_databases(tx, id, &removed, &added).await?;
    }
    if !lost.is_empty() || !gained.is_empty() {
        save_folders(tx, id, &lost, &gained).await?;
    }
    Ok(true)
}

async fn save_databases(
    tx: &mut Transaction<'_, Sqlite>,
    id: i64,
    removed: &[&RoleDatabase],
    added: &[&RoleDatabase],
) -> Result<(), StoreError> {
    let projects: Vec<_> = removed.iter().chain(added).map(|g| g.project_id).collect();
    let protected: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM field_sources \
         WHERE project_id IN (SELECT value FROM json_each(?)))",
    )
    .bind(json_fields::encode(&projects)?)
    .fetch_one(&mut **tx)
    .await?;
    if protected {
        return Err(StoreError::Conflict);
    }
    sqlx::query(
        "DELETE FROM role_projects WHERE role_id = ? \
         AND project_id IN (SELECT value ->> 'project_id' FROM json_each(?))",
    )
    .bind(id)
    .bind(json_fields::encode(&removed)?)
    .execute(&mut **tx)
    .await?;
    sqlx::query(
        "INSERT INTO role_projects (role_id, project_id, builder_only) \
         SELECT ?1, value ->> 'project_id', coalesce(value ->> 'builder_only', 0) FROM json_each(?2)",
    )
    .bind(id)
    .bind(json_fields::encode(&added)?)
    .execute(&mut **tx)
    .await
    .map_err(invalid_reference)?;
    Ok(())
}

async fn save_folders(
    tx: &mut Transaction<'_, Sqlite>,
    id: i64,
    lost: &[&RoleFolder],
    gained: &[&RoleFolder],
) -> Result<(), StoreError> {
    sqlx::query(
        "DELETE FROM role_folders WHERE role_id = ? \
         AND folder_id IN (SELECT value ->> 'folder_id' FROM json_each(?))",
    )
    .bind(id)
    .bind(json_fields::encode(&lost)?)
    .execute(&mut **tx)
    .await?;
    sqlx::query(
        "INSERT INTO role_folders (role_id, folder_id, can_build) \
         SELECT ?1, value ->> 'folder_id', value ->> 'can_build' FROM json_each(?2)",
    )
    .bind(id)
    .bind(json_fields::encode(&gained)?)
    .execute(&mut **tx)
    .await
    .map_err(invalid_reference)?;
    Ok(())
}
