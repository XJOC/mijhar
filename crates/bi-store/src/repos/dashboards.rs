mod analytics;

use std::collections::HashSet;

use sqlx::{Sqlite, SqliteExecutor, SqlitePool, Transaction};

use crate::error::StoreError;
use crate::json_fields::{self, DashboardFilter, PeriodConfig};
use crate::models::{Dashboard, DashboardRow, DashboardSummary};
use crate::repos::arrangement::Spot;
use crate::repos::locks;
use crate::repos::permissions::require_revision;
use crate::repos::tabs::{self, TabError};
use crate::repos::widgets::{self, WidgetInput};

pub use analytics::placement_filters_fit;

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

pub async fn create_at(
    pool: &SqlitePool,
    folder_id: i64,
    input: &DashboardInput,
    revision: i64,
) -> Result<Dashboard, StoreError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    require_revision(&mut tx, revision).await?;
    let dashboard = insert(&mut *tx, folder_id, input).await?.try_into()?;
    tx.commit().await?;
    Ok(dashboard)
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
        widgets::insert(&mut tx, dashboard.id, widget, spot).await?;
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
            widgets::insert(&mut tx, dashboard.id, &placed, spot).await?;
        }
    }
    tx.commit().await?;
    Ok(dashboard)
}

pub(super) async fn insert<'e>(
    executor: impl SqliteExecutor<'e>,
    folder_id: i64,
    input: &DashboardInput,
) -> Result<DashboardRow, StoreError> {
    let filters = filters_json(&input.filters)?;
    let row = sqlx::query_as(
        "INSERT INTO dashboards_all (folder_id, title, description, filters_json) \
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
    update_stored(pool, id, folder_id, input, None).await
}

pub async fn update_at(
    pool: &SqlitePool,
    id: i64,
    folder_id: i64,
    input: &DashboardInput,
    revision: i64,
) -> Result<Dashboard, StoreError> {
    update_stored(pool, id, folder_id, input, Some(revision)).await
}

async fn update_stored(
    pool: &SqlitePool,
    id: i64,
    folder_id: i64,
    input: &DashboardInput,
    revision: Option<i64>,
) -> Result<Dashboard, StoreError> {
    let mut tx = widgets::begin_widget_write(pool, revision).await?;
    let saved = get(&mut *tx, id).await?;
    let valid = |p: &PeriodConfig| analytics::defaults_preserved(p, &saved.filters, &input.filters);
    input
        .apply(tx, &saved, folder_id, valid)
        .await?
        .ok_or(StoreError::Conflict)
}

impl DashboardInput {
    /// Save only against the board the caller authorized. An ordinary edit
    /// can change its sources without advancing the permission revision.
    /// None means that a placement or a pin locks the proposed filters.
    pub async fn update_on(
        &self,
        pool: &SqlitePool,
        saved: &Dashboard,
        folder_id: i64,
        revision: i64,
        defaults_fit: impl Fn(&PeriodConfig) -> bool,
    ) -> Result<Option<Dashboard>, StoreError> {
        let mut tx = widgets::begin_widget_write(pool, Some(revision)).await?;
        if get(&mut *tx, saved.id).await? != *saved {
            return Err(StoreError::Conflict);
        }
        self.apply(tx, saved, folder_id, defaults_fit).await
    }

    async fn apply(
        &self,
        mut tx: Transaction<'_, Sqlite>,
        saved: &Dashboard,
        folder_id: i64,
        defaults_fit: impl Fn(&PeriodConfig) -> bool,
    ) -> Result<Option<Dashboard>, StoreError> {
        if !locks::filters_are_independent(&self.filters)
            && locks::of_dashboard_in(&mut tx, saved.id).await?.has_pins()
        {
            return Ok(None);
        }
        if !placement_filters_fit(&mut tx, saved, &self.filters, defaults_fit).await? {
            return Ok(None);
        }
        let dashboard = update_in(&mut *tx, saved.id, folder_id, self).await?;
        tx.commit().await?;
        Ok(Some(dashboard))
    }
}

async fn update_in<'e>(
    executor: impl SqliteExecutor<'e>,
    id: i64,
    folder_id: i64,
    input: &DashboardInput,
) -> Result<Dashboard, StoreError> {
    let filters = filters_json(&input.filters)?;
    let row: Option<DashboardRow> = sqlx::query_as(
        "UPDATE dashboards_all SET folder_id = ?, title = ?, description = ?, filters_json = ?, \
         updated_at = datetime('now') WHERE id = ? AND trashed_at IS NULL RETURNING *",
    )
    .bind(folder_id)
    .bind(&input.title)
    .bind(&input.description)
    .bind(filters)
    .bind(id)
    .fetch_optional(executor)
    .await?;
    row.ok_or(StoreError::NotFound)?.try_into()
}

/// Stored filters that no longer match `DashboardFilter` are an error.
pub async fn get<'e>(pool: impl SqliteExecutor<'e>, id: i64) -> Result<Dashboard, StoreError> {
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

// Filter values reach the query by name, so two filters with one name would
// make it ambiguous which value is meant.
fn filters_json(filters: &[DashboardFilter]) -> Result<String, StoreError> {
    let mut names = HashSet::new();
    if !filters.iter().all(|f| names.insert(f.name.as_str())) {
        return Err(StoreError::Conflict);
    }
    json_fields::encode(&filters)
}
