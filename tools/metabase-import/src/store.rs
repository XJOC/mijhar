//! Everything that touches the mijhar database: reading the databases and
//! what an earlier run wrote, and writing the plan with `--apply`. Each
//! database's dashboards go under a project named after it, one folder per
//! Metabase collection.

use std::collections::HashMap;

use bi_store::StoreError;
use bi_store::folder_tree::FolderTree;
use bi_store::repos::folders::{self, FolderError, FolderInput};
use bi_store::repos::schema_labels::{self, LabelsError};
use bi_store::repos::tabs::TabError;
use bi_store::repos::{dashboards, projects};
use sqlx::SqlitePool;

use crate::classify::{Target, Targets};
use crate::plan::{Existing, Plan, PlannedDashboard};
use crate::projects::Resolved;

#[derive(Debug, thiserror::Error)]
pub(crate) enum StoreStepError {
    #[error("no mijhar project has the slug {0:?}")]
    UnknownProject(String),
    #[error(transparent)]
    Store(#[from] StoreError),
    #[error(transparent)]
    Tabs(#[from] TabError),
    #[error(transparent)]
    Folders(#[from] FolderError),
    #[error(transparent)]
    Labels(#[from] LabelsError),
}

/// Resolves each `--map` slug to its project.
pub(crate) async fn targets(
    pool: &SqlitePool,
    maps: &[(i64, String)],
) -> Result<Targets, StoreStepError> {
    let mut targets = Targets::new();
    for (database, slug) in maps {
        let project = projects::get_by_slug(pool, slug)
            .await
            .map_err(|err| match err {
                StoreError::NotFound => StoreStepError::UnknownProject(slug.clone()),
                other => StoreStepError::Store(other),
            })?;
        let target = Target {
            project_id: project.id,
            slug: project.slug,
            db_name: project.db_name,
        };
        targets.insert(*database, target);
    }
    Ok(targets)
}

/// Writes the new projects some question moves into, with their connection
/// fields and no password, and gives each its real id. They are written
/// before any dashboard, and a failed dashboard leaves them: the next run
/// finds each one by its connection.
pub(crate) async fn create_projects(
    pool: &SqlitePool,
    resolved: &mut Resolved,
) -> Result<(), StoreError> {
    for project in resolved.new_projects_mut() {
        project.project_id = projects::create(pool, &project.input()).await?.id;
    }
    Ok(())
}

/// The folders and dashboard titles under the project of every mapped
/// database. A database not written yet, in a trial run, has none.
pub(crate) async fn existing(pool: &SqlitePool, targets: &Targets) -> Result<Existing, StoreError> {
    let mut project_ids: Vec<i64> = targets.values().map(|t| t.project_id).collect();
    project_ids.sort_unstable();
    project_ids.dedup();
    let tree = folders::tree(pool).await?;
    let mut out = Existing::default();
    for project_id in project_ids {
        out.labels
            .insert(project_id, schema_labels::list(pool, project_id).await?);
        let Some(root) = root_of(pool, &tree, project_id).await? else {
            continue;
        };
        for folder in tree.children(root) {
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

/// The project named after database `project_id`, if there is one yet.
pub(crate) async fn root_of(
    pool: &SqlitePool,
    tree: &FolderTree,
    project_id: i64,
) -> Result<Option<i64>, StoreError> {
    let name = match projects::get(pool, project_id).await {
        Ok(database) => database.name,
        Err(StoreError::NotFound) => return Ok(None),
        Err(other) => return Err(other),
    };
    Ok(tree
        .roots()
        .find(|root| root.name == name)
        .map(|root| root.id))
}

/// Writes every planned dashboard, creating folders as needed.
pub(crate) async fn apply(
    pool: &SqlitePool,
    plan: &Plan,
    existing: &Existing,
) -> Result<(), StoreStepError> {
    let mut folder_ids = existing.folders.clone();
    for planned in &plan.dashboards {
        let folder_id = folder_id(pool, planned, &mut folder_ids).await?;
        write_dashboard(pool, folder_id, planned).await?;
    }
    write_labels(pool, plan).await
}

/// One transaction per table, which holds all that table's names. A name
/// the project already has is in the plan as it was, so rewriting the table
/// changes nothing but what is new.
async fn write_labels(pool: &SqlitePool, plan: &Plan) -> Result<(), StoreStepError> {
    for project in &plan.labels.projects {
        for table in &project.tables {
            schema_labels::replace_table(
                pool,
                project.project_id,
                &table.name,
                table.label.as_deref(),
                &table.columns,
            )
            .await?;
        }
    }
    Ok(())
}

async fn folder_id(
    pool: &SqlitePool,
    planned: &PlannedDashboard,
    folder_ids: &mut HashMap<(i64, String), i64>,
) -> Result<i64, StoreStepError> {
    let project_id = planned.target.project_id;
    let key = (project_id, planned.folder.clone());
    if let Some(id) = folder_ids.get(&key) {
        return Ok(*id);
    }
    let tree = folders::tree(pool).await?;
    let root = match root_of(pool, &tree, project_id).await? {
        Some(root) => root,
        None => {
            let name = projects::get(pool, project_id).await?.name;
            let input = FolderInput {
                parent_id: None,
                name,
                sort_order: 0,
            };
            folders::create(pool, &input).await?.id
        }
    };
    // New folders go after the ones the admin already ordered.
    let sort_order = tree
        .children(root)
        .map(|f| f.sort_order + 1)
        .max()
        .unwrap_or(0);
    let input = FolderInput {
        parent_id: Some(root),
        name: planned.folder.clone(),
        sort_order,
    };
    let folder = folders::create(pool, &input).await?;
    folder_ids.insert(key, folder.id);
    Ok(folder.id)
}

/// One transaction per dashboard: a failing widget leaves nothing behind,
/// so the next run does not find the title and skip a half-written dashboard.
async fn write_dashboard(
    pool: &SqlitePool,
    folder_id: i64,
    planned: &PlannedDashboard,
) -> Result<(), StoreStepError> {
    if planned.tabs.is_empty() {
        dashboards::create_with_widgets(pool, folder_id, &planned.input, &planned.widgets).await?;
    } else {
        dashboards::create_with_tabs(pool, folder_id, &planned.input, &planned.tabs).await?;
    }
    Ok(())
}
