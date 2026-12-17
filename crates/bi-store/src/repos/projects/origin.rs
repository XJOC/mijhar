use sqlx::{Sqlite, SqliteConnection, SqlitePool, Transaction};

use crate::StoreError;
use crate::repos::permissions;

pub async fn suspend(
    pool: &SqlitePool,
    project_id: i64,
    expected_write_revision: i64,
    expected_source_revision: i64,
) -> Result<(), StoreError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    permissions::require_revision(&mut tx, expected_write_revision).await?;
    suspend_in(&mut tx, project_id, expected_source_revision).await?;
    tx.commit().await?;
    Ok(())
}

/// The caller must roll back the entire transaction on error.
pub async fn suspend_in(
    tx: &mut Transaction<'_, Sqlite>,
    project_id: i64,
    expected_source_revision: i64,
) -> Result<(), StoreError> {
    let next = expected_source_revision
        .checked_add(1)
        .ok_or(StoreError::Conflict)?;
    let revision: i64 = sqlx::query_scalar("SELECT revision FROM field_state WHERE id = 1")
        .fetch_one(&mut **tx)
        .await?;
    let expected = revision.checked_add(1).ok_or(StoreError::Conflict)?;
    let updated = sqlx::query(
        "UPDATE field_sources SET suspended = 1, source_revision = ?
         WHERE project_id = ? AND source_revision = ? AND source_revision > 0",
    )
    .bind(next)
    .bind(project_id)
    .bind(expected_source_revision)
    .execute(&mut **tx)
    .await?;
    if updated.rows_affected() != 1 {
        return Err(StoreError::Conflict);
    }
    sqlx::query("DELETE FROM field_origins WHERE project_id = ?")
        .bind(project_id)
        .execute(&mut **tx)
        .await?;
    // The source trigger checks session revocation and leaves this increment to us.
    permissions::advance_revision(tx).await?;
    let complete: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM field_sources CROSS JOIN field_state
            WHERE project_id = ?1 AND source_revision = ?2 AND suspended = 1
              AND id = 1 AND revision = ?3
              AND NOT EXISTS (SELECT 1 FROM field_origins WHERE project_id = ?1)
              AND NOT EXISTS (SELECT 1 FROM field_assistant_links WHERE project_id = ?1)
         )",
    )
    .bind(project_id)
    .bind(next)
    .bind(expected)
    .fetch_one(&mut **tx)
    .await?;
    if !complete {
        return Err(StoreError::Conflict);
    }
    Ok(())
}

/// Record the approved generation inside the caller's confirmation transaction.
pub async fn record_origin_in(
    conn: &mut SqliteConnection,
    project_id: i64,
    source_revision: i64,
    tag: &[u8; 28],
) -> Result<(), StoreError> {
    let saved = sqlx::query(
        "INSERT INTO field_origins(project_id, tag)
         SELECT f.project_id, ? FROM field_sources f JOIN projects p ON p.id = f.project_id
         WHERE f.project_id = ? AND f.source_revision = ? AND f.source_revision > 0
           AND p.env_url_key IS NOT NULL AND p.env_url_key <> ''
           AND p.db_host IS NULL AND p.db_port IS NULL AND p.db_user IS NULL
           AND p.db_password_enc IS NULL
         ON CONFLICT(project_id) DO UPDATE SET tag = excluded.tag",
    )
    .bind(tag.as_slice())
    .bind(project_id)
    .bind(source_revision)
    .execute(&mut *conn)
    .await?;
    if saved.rows_affected() != 1 {
        return Err(StoreError::Conflict);
    }
    Ok(())
}
