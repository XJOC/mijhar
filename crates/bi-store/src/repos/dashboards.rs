use std::collections::HashSet;

use sqlx::{SqliteExecutor, SqlitePool};

use crate::error::StoreError;
use crate::json_fields::{self, DashboardFilter};
use crate::models::{Dashboard, DashboardRow, DashboardSummary};
use crate::repos::arrangement::Spot;
use crate::repos::tabs::{self, TabError};
use crate::repos::widgets::{self, WidgetInput};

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
    insert(pool, folder_id, input).await?.try_into()
}

/// Writes a dashboard and all its widgets in one transaction, so a failing
/// widget leaves neither behind. Fails as `create` and `widgets::create` do.
pub async fn create_with_widgets(
    pool: &SqlitePool,
    folder_id: i64,
    input: &DashboardInput,
    widgets: &[WidgetInput],
) -> Result<Dashboard, StoreError> {
    let mut tx = pool.begin().await?;
    let dashboard: Dashboard = insert(&mut *tx, folder_id, input).await?.try_into()?;
    for widget in widgets {
        let spot = Spot::unplaced(widget.position);
        widgets::insert(&mut *tx, dashboard.id, widget, spot).await?;
    }
    tx.commit().await?;
    Ok(dashboard)
}

/// One tab of a dashboard written with `create_with_tabs`, and its cards.
#[derive(Debug, Clone)]
pub struct TabInput {
    pub name: String,
    /// Their `tab_id` is set by the write, whatever it holds here.
    pub widgets: Vec<WidgetInput>,
}

/// Writes a dashboard with its tabs and their cards in one transaction, so
/// a failure leaves none of them behind. The tabs rule is `repos::tabs`':
/// fewer than two tabs is `Refused`, a repeated name `Conflict`. Otherwise
/// fails as `create_with_widgets` does.
pub async fn create_with_tabs(
    pool: &SqlitePool,
    folder_id: i64,
    input: &DashboardInput,
    tab_list: &[TabInput],
) -> Result<Dashboard, TabError> {
    let mut tx = pool.begin().await?;
    let dashboard: Dashboard = insert(&mut *tx, folder_id, input).await?.try_into()?;
    let names: Vec<&str> = tab_list.iter().map(|tab| tab.name.as_str()).collect();
    let ids = tabs::insert_all(&mut tx, dashboard.id, &names).await?;
    for (tab, tab_id) in tab_list.iter().zip(ids) {
        for widget in &tab.widgets {
            let placed = WidgetInput {
                tab_id: Some(tab_id),
                ..widget.clone()
            };
            let spot = Spot::unplaced(placed.position);
            widgets::insert(&mut *tx, dashboard.id, &placed, spot).await?;
        }
    }
    tx.commit().await?;
    Ok(dashboard)
}

async fn insert<'e>(
    executor: impl SqliteExecutor<'e>,
    folder_id: i64,
    input: &DashboardInput,
) -> Result<DashboardRow, StoreError> {
    let filters = filters_json(&input.filters)?;
    let row = sqlx::query_as(
        "INSERT INTO dashboards (folder_id, title, description, filters_json) \
         VALUES (?, ?, ?, ?) RETURNING *",
    )
    .bind(folder_id)
    .bind(&input.title)
    .bind(&input.description)
    .bind(filters)
    .fetch_one(executor)
    .await?;
    Ok(row)
}

/// Saves the fields and puts the dashboard in `folder_id`, which may belong
/// to another project. A missing dashboard or folder is `NotFound`; a
/// repeated filter name is `Conflict`.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    folder_id: i64,
    input: &DashboardInput,
) -> Result<Dashboard, StoreError> {
    let filters = filters_json(&input.filters)?;
    let row: Option<DashboardRow> = sqlx::query_as(
        "UPDATE dashboards SET folder_id = ?, title = ?, description = ?, filters_json = ?, \
         updated_at = datetime('now') WHERE id = ? RETURNING *",
    )
    .bind(folder_id)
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
