use sqlx::SqlitePool;

use crate::error::{StoreError, restricted};
use crate::models::Folder;

/// A missing project is `NotFound`.
pub async fn create(
    pool: &SqlitePool,
    project_id: i64,
    name: &str,
    sort_order: i64,
) -> Result<Folder, StoreError> {
    let folder = sqlx::query_as(
        "INSERT INTO folders (project_id, name, sort_order) VALUES (?, ?, ?) RETURNING *",
    )
    .bind(project_id)
    .bind(name)
    .bind(sort_order)
    .fetch_one(pool)
    .await?;
    Ok(folder)
}

pub async fn update(
    pool: &SqlitePool,
    id: i64,
    name: &str,
    sort_order: i64,
) -> Result<Folder, StoreError> {
    sqlx::query_as("UPDATE folders SET name = ?, sort_order = ? WHERE id = ? RETURNING *")
        .bind(name)
        .bind(sort_order)
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or(StoreError::NotFound)
}

pub async fn get(pool: &SqlitePool, id: i64) -> Result<Folder, StoreError> {
    sqlx::query_as("SELECT * FROM folders WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or(StoreError::NotFound)
}

pub async fn list(pool: &SqlitePool, project_id: i64) -> Result<Vec<Folder>, StoreError> {
    let folders =
        sqlx::query_as("SELECT * FROM folders WHERE project_id = ? ORDER BY sort_order, id")
            .bind(project_id)
            .fetch_all(pool)
            .await?;
    Ok(folders)
}

/// Every folder of every project, in display order within its project, for
/// the workspace tree.
pub async fn list_all(pool: &SqlitePool) -> Result<Vec<Folder>, StoreError> {
    let folders = sqlx::query_as("SELECT * FROM folders ORDER BY project_id, sort_order, id")
        .fetch_all(pool)
        .await?;
    Ok(folders)
}

/// A folder that still has dashboards is `NotEmpty`.
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM folders WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await
        .map_err(restricted)?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}
