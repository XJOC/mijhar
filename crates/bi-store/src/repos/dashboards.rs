use std::collections::HashSet;

use sqlx::SqlitePool;

use crate::error::StoreError;
use crate::json_fields::{self, DashboardFilter};
use crate::models::{Dashboard, DashboardRow, DashboardSummary};

/// The editable fields of a dashboard, for both create and update.
#[derive(Debug, Clone)]
pub struct DashboardInput {
    pub title: String,
    pub description: String,
    pub filters: Vec<DashboardFilter>,
}

/// A missing folder is `NotFound`; a repeated filter name is `Conflict`.
pub async fn create(
    pool: &SqlitePool,
    folder_id: i64,
    input: &DashboardInput,
) -> Result<Dashboard, StoreError> {
    let filters = filters_json(&input.filters)?;
    let row: DashboardRow = sqlx::query_as(
        "INSERT INTO dashboards (folder_id, title, description, filters_json) \
         VALUES (?, ?, ?, ?) RETURNING *",
    )
    .bind(folder_id)
    .bind(&input.title)
    .bind(&input.description)
    .bind(filters)
    .fetch_one(pool)
    .await?;
    row.try_into()
}

/// A repeated filter name is `Conflict`.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    input: &DashboardInput,
) -> Result<Dashboard, StoreError> {
    let filters = filters_json(&input.filters)?;
    let row: Option<DashboardRow> = sqlx::query_as(
        "UPDATE dashboards SET title = ?, description = ?, filters_json = ?, \
         updated_at = datetime('now') WHERE id = ? RETURNING *",
    )
    .bind(&input.title)
    .bind(&input.description)
    .bind(filters)
    .bind(id)
    .fetch_optional(pool)
    .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

/// Stored filters that no longer match `DashboardFilter` are an error.
pub async fn get(pool: &SqlitePool, id: i64) -> Result<Dashboard, StoreError> {
    let row: Option<DashboardRow> = sqlx::query_as("SELECT * FROM dashboards WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

/// The dashboards of one folder, for the workspace tree.
pub async fn list(pool: &SqlitePool, folder_id: i64) -> Result<Vec<DashboardSummary>, StoreError> {
    let dashboards =
        sqlx::query_as("SELECT id, title FROM dashboards WHERE folder_id = ? ORDER BY title, id")
            .bind(folder_id)
            .fetch_all(pool)
            .await?;
    Ok(dashboards)
}

/// Its widgets go with it (`ON DELETE CASCADE`).
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM dashboards WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

// Filter values reach the query by name, so two filters with one name would
// make it ambiguous which value is meant.
fn filters_json(filters: &[DashboardFilter]) -> Result<String, StoreError> {
    let mut names = HashSet::new();
    if !filters.iter().all(|f| names.insert(f.name.as_str())) {
        return Err(StoreError::Conflict);
    }
    json_fields::encode(&filters)
}
