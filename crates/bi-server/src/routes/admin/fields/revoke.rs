mod remove;
#[cfg(test)]
mod tests;

use bi_store::{StoreError, repos::projects};
use sqlx::{Sqlite, SqliteConnection, Transaction};

use super::model::{Remove, Revoke, Suspend};
use crate::error::AppError;

// Read only the protected source and targeted grant. Outages, suspension and
// unrelated roles must not prevent local removal.
async fn source(conn: &mut SqliteConnection, project: i64, revision: i64) -> Result<i64, AppError> {
    sqlx::query_scalar(
        "SELECT source_revision FROM field_sources CROSS JOIN field_state
        WHERE project_id=? AND id=1 AND revision=?",
    )
    .bind(project)
    .bind(revision)
    .fetch_optional(conn)
    .await
    .map_err(StoreError::from)?
    .ok_or(AppError::Conflict)
}

async fn advanced(conn: &mut SqliteConnection, previous: i64) -> Result<i64, AppError> {
    sqlx::query_scalar("SELECT revision FROM field_state WHERE id=1 AND revision>?")
        .bind(previous)
        .fetch_optional(conn)
        .await
        .map_err(StoreError::from)?
        .ok_or(AppError::Conflict)
}

pub(super) async fn suspend(
    tx: &mut Transaction<'_, Sqlite>,
    project_id: i64,
    input: &Suspend,
) -> Result<i64, AppError> {
    let generation = source(tx, project_id, input.revision).await?;
    projects::origin::suspend_in(tx, project_id, generation).await?;
    advanced(tx, input.revision).await
}

pub(super) async fn revoke(
    tx: &mut Transaction<'_, Sqlite>,
    project_id: i64,
    input: &Revoke,
) -> Result<i64, AppError> {
    let generation = source(tx, project_id, input.revision).await?;
    // Positional tables accepted by serde would become valid grants on rewrite.
    let (scoped, json): (bool, Option<String>) = sqlx::query_as(
        "SELECT sc.mode IS NOT NULL,
            CASE WHEN sc.mode='selected' AND rp.builder_only=1
                AND NOT EXISTS (SELECT 1 FROM json_each(sc.selection_json) WHERE type<>'object')
            THEN sc.selection_json END
         FROM role_projects rp JOIN roles r ON r.id=rp.role_id
         LEFT JOIN role_field_scopes sc USING(role_id,project_id)
         WHERE rp.project_id=? AND rp.role_id=? AND r.is_admin=0",
    )
    .bind(project_id)
    .bind(input.role_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(StoreError::from)?
    .ok_or(AppError::Conflict)?;
    let remaining = match &input.remove {
        Remove::All => None,
        Remove::Tables(items) => {
            remove::subtract(json.as_deref().ok_or(AppError::InvalidInput)?, items)?
        }
    };
    persist(tx, project_id, input.role_id, remaining.as_deref(), scoped).await?;
    verify(
        tx,
        project_id,
        input.role_id,
        generation,
        remaining.as_deref(),
    )
    .await?;
    advanced(tx, input.revision).await
}

async fn persist(
    conn: &mut SqliteConnection,
    project_id: i64,
    role: i64,
    remaining: Option<&str>,
    scoped: bool,
) -> Result<(), AppError> {
    let changed = if let Some(json) = remaining {
        sqlx::query(
            "UPDATE role_field_scopes SET selection_json=?
             WHERE project_id=? AND role_id=? AND mode='selected'",
        )
        .bind(json)
        .bind(project_id)
        .bind(role)
        .execute(&mut *conn)
        .await
    } else {
        sqlx::query("DELETE FROM role_projects WHERE project_id=? AND role_id=?")
            .bind(project_id)
            .bind(role)
            .execute(&mut *conn)
            .await
    }
    .map_err(StoreError::from)?;
    if changed.rows_affected() != 1 {
        return Err(AppError::Conflict);
    }
    // Only the cascading scope deletion increments the access revision.
    if !scoped {
        sqlx::query("UPDATE field_state SET revision=revision+1 WHERE id=1")
            .execute(&mut *conn)
            .await
            .map_err(StoreError::from)?;
        sqlx::query("DELETE FROM field_assistant_links WHERE role_id=? AND project_id=?")
            .bind(role)
            .bind(project_id)
            .execute(&mut *conn)
            .await
            .map_err(StoreError::from)?;
    }
    Ok(())
}

async fn verify(
    conn: &mut SqliteConnection,
    project: i64,
    role: i64,
    generation: i64,
    remaining: Option<&str>,
) -> Result<(), AppError> {
    let complete: bool = sqlx::query_scalar(
        "SELECT EXISTS (
           SELECT 1 FROM field_sources WHERE project_id=?1 AND source_revision=?3
         ) AND NOT EXISTS (
           SELECT 1 FROM field_assistant_links WHERE project_id=?1 AND role_id=?2
         ) AND CASE WHEN ?4 IS NULL THEN
           NOT EXISTS (SELECT 1 FROM role_projects WHERE project_id=?1 AND role_id=?2)
           AND NOT EXISTS (SELECT 1 FROM role_field_scopes WHERE project_id=?1 AND role_id=?2)
           AND NOT EXISTS (SELECT 1 FROM sessions WHERE assistant_hash IS NOT NULL
                           AND json_extract(assistant_scope,'$.role_id')=?2)
         ELSE EXISTS (
           SELECT 1 FROM role_projects JOIN role_field_scopes USING(role_id,project_id)
           WHERE project_id=?1 AND role_id=?2 AND builder_only=1 AND mode='selected'
             AND selection_json=?4
         ) END",
    )
    .bind(project)
    .bind(role)
    .bind(generation)
    .bind(remaining)
    .fetch_one(conn)
    .await
    .map_err(StoreError::from)?;
    if !complete {
        return Err(AppError::Conflict);
    }
    Ok(())
}
