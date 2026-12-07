//! Everything that touches the mijhar database: reading the projects and
//! what an earlier run wrote, and writing the plan with `--apply`.

use std::collections::HashMap;

use bi_store::StoreError;
use bi_store::repos::{dashboards, folders, projects, widgets};
use sqlx::SqlitePool;

use crate::classify::{Target, Targets};
use crate::plan::{Existing, Plan, PlannedDashboard};

#[derive(Debug, thiserror::Error)]
pub(crate) enum StoreStepError {
    #[error("no mijhar project has the slug {0:?}")]
    UnknownProject(String),
    #[error(transparent)]
    Store(#[from] StoreError),
}

/// Resolves each `--map` slug to its project.
pub(crate) async fn targets(
    pool: &SqlitePool,
    maps: &[(i64, String)],
) -> Result<Targets, StoreStepError> {
    let projects = projects::list(pool).await?;
    let mut targets = Targets::new();
    for (database, slug) in maps {
        let project = projects
            .iter()
            .find(|p| &p.slug == slug)
            .ok_or_else(|| StoreStepError::UnknownProject(slug.clone()))?;
        let target = Target {
            project_id: project.id,
            slug: project.slug.clone(),
            db_name: project.db_name.clone(),
        };
        targets.insert(*database, target);
    }
    Ok(targets)
}

/// The folders and dashboard titles of every mapped project.
pub(crate) async fn existing(pool: &SqlitePool, targets: &Targets) -> Result<Existing, StoreError> {
    let mut project_ids: Vec<i64> = targets.values().map(|t| t.project_id).collect();
    project_ids.sort_unstable();
    project_ids.dedup();
    let mut out = Existing::default();
    for project_id in project_ids {
        for folder in folders::list(pool, project_id).await? {
            let key = (project_id, folder.name.clone());
            out.folders.entry(key).or_insert(folder.id);
            for dashboard in dashboards::list(pool, folder.id).await? {
                let title = (project_id, folder.name.clone(), dashboard.title);
                out.titles.insert(title);
            }
        }
    }
    Ok(out)
}

/// Writes every planned dashboard, creating folders as needed.
pub(crate) async fn apply(
    pool: &SqlitePool,
    plan: &Plan,
    existing: &Existing,
) -> Result<(), StoreError> {
    let mut folder_ids = existing.folders.clone();
    for planned in &plan.dashboards {
        let folder_id = folder_id(pool, planned, &mut folder_ids).await?;
        write_dashboard(pool, folder_id, planned).await?;
    }
    Ok(())
}

async fn folder_id(
    pool: &SqlitePool,
    planned: &PlannedDashboard,
    folder_ids: &mut HashMap<(i64, String), i64>,
) -> Result<i64, StoreError> {
    let project_id = planned.target.project_id;
    let key = (project_id, planned.folder.clone());
    if let Some(id) = folder_ids.get(&key) {
        return Ok(*id);
    }
    // New folders go after the ones the admin already ordered.
    let sort_order = folders::list(pool, project_id)
        .await?
        .iter()
        .map(|f| f.sort_order + 1)
        .max()
        .unwrap_or(0);
    let folder = folders::create(pool, project_id, &planned.folder, sort_order).await?;
    folder_ids.insert(key, folder.id);
    Ok(folder.id)
}

/// `bi-store` has no transactions, so a dashboard whose widget fails is
/// deleted again (its widgets go with it). Otherwise the next run would
/// find the title and skip a half-written dashboard.
async fn write_dashboard(
    pool: &SqlitePool,
    folder_id: i64,
    planned: &PlannedDashboard,
) -> Result<(), StoreError> {
    let dashboard = dashboards::create(pool, folder_id, &planned.input).await?;
    for widget in &planned.widgets {
        if let Err(err) = widgets::create(pool, dashboard.id, widget).await {
            if let Err(cleanup) = dashboards::delete(pool, dashboard.id).await {
                tracing::error!(error = %cleanup, dashboard = dashboard.id, "could not remove a half-written dashboard");
            }
            return Err(err);
        }
    }
    Ok(())
}
