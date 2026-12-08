use sqlx::SqlitePool;

use crate::error::{StoreError, restricted};
use crate::models::Project;

/// The editable fields of a project, for both create and update.
#[derive(Debug, Clone)]
pub struct ProjectInput {
    pub name: String,
    pub slug: String,
    pub kind: String,
    pub env_url_key: String,
    pub db_name: String,
    pub max_connections: i64,
    pub max_rows: i64,
    pub max_bytes: i64,
    pub query_timeout_ms: i64,
    pub is_active: bool,
}

/// A duplicate `slug` or `env_url_key` is a `Conflict`.
pub async fn create(pool: &SqlitePool, input: &ProjectInput) -> Result<Project, StoreError> {
    let project = sqlx::query_as(
        "INSERT INTO projects (name, slug, kind, env_url_key, db_name, max_connections, \
         max_rows, max_bytes, query_timeout_ms, is_active) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(&input.name)
    .bind(&input.slug)
    .bind(&input.kind)
    .bind(&input.env_url_key)
    .bind(&input.db_name)
    .bind(input.max_connections)
    .bind(input.max_rows)
    .bind(input.max_bytes)
    .bind(input.query_timeout_ms)
    .bind(input.is_active)
    .fetch_one(pool)
    .await?;
    Ok(project)
}

pub async fn update(
    pool: &SqlitePool,
    id: i64,
    input: &ProjectInput,
) -> Result<Project, StoreError> {
    sqlx::query_as(
        "UPDATE projects SET name = ?, slug = ?, kind = ?, env_url_key = ?, db_name = ?, \
         max_connections = ?, max_rows = ?, max_bytes = ?, query_timeout_ms = ?, is_active = ? \
         WHERE id = ? RETURNING *",
    )
    .bind(&input.name)
    .bind(&input.slug)
    .bind(&input.kind)
    .bind(&input.env_url_key)
    .bind(&input.db_name)
    .bind(input.max_connections)
    .bind(input.max_rows)
    .bind(input.max_bytes)
    .bind(input.query_timeout_ms)
    .bind(input.is_active)
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or(StoreError::NotFound)
}

pub async fn get(pool: &SqlitePool, id: i64) -> Result<Project, StoreError> {
    sqlx::query_as("SELECT * FROM projects WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or(StoreError::NotFound)
}

pub async fn get_by_slug(pool: &SqlitePool, slug: &str) -> Result<Project, StoreError> {
    sqlx::query_as("SELECT * FROM projects WHERE slug = ?")
        .bind(slug)
        .fetch_optional(pool)
        .await?
        .ok_or(StoreError::NotFound)
}

pub async fn list(pool: &SqlitePool) -> Result<Vec<Project>, StoreError> {
    let projects = sqlx::query_as("SELECT * FROM projects ORDER BY name, id")
        .fetch_all(pool)
        .await?;
    Ok(projects)
}

/// A project that still has folders is `NotEmpty`, and so is one that a
/// widget on another project's dashboard reads from. Its permissions and
/// query logs go with it (`ON DELETE CASCADE`).
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM projects WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await
        .map_err(restricted)?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}
