//! Everything that touches the mijhar database: reading the databases and
//! what an earlier run wrote, and writing the plan with `--apply`. Folders
//! follow Metabase's collection tree and no database (plan 2.31), and the
//! saved questions are written before the dashboards that place them.

use std::collections::HashMap;

use bi_engine::source::SourceKind;
use bi_store::StoreError;
use bi_store::folder_tree::FolderTree;
use bi_store::repos::folders::{self, FolderError, FolderInput};
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::schema_labels::{self, LabelsError};
use bi_store::repos::tabs::TabError;
use bi_store::repos::widgets::WidgetInput;
use bi_store::repos::{dashboards, projects, trash};
use sqlx::SqlitePool;

use crate::classify::{Target, Targets};
use crate::collections::FolderPath;
use crate::plan::{Existing, HeldQuestion, Plan, PlannedDashboard, PlannedFolder, PlannedQuestion};
use crate::projects::Resolved;

#[derive(Debug, thiserror::Error)]
pub enum StoreStepError {
    #[error("no mijhar database has the slug {0:?}")]
    UnknownProject(String),
    #[error("unsupported engine for the mapped mijhar database")]
    UnsupportedEngine,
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
            kind: SourceKind::from_name(&project.kind)
                .map_err(|_| StoreStepError::UnsupportedEngine)?,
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

/// Every folder with the dashboard titles and saved questions in it, and the
/// table and column names of every mapped database. A database not written
/// yet, in a trial run, has none. What is in the trash is there too: an
/// import neither writes it again nor brings it back.
pub(crate) async fn existing(pool: &SqlitePool, targets: &Targets) -> Result<Existing, StoreError> {
    let mut project_ids: Vec<i64> = targets.values().map(|t| t.project_id).collect();
    project_ids.sort_unstable();
    project_ids.dedup();
    let mut out = Existing::default();
    for project_id in project_ids {
        out.labels
            .insert(project_id, schema_labels::list(pool, project_id).await?);
    }
    let tree = folders::tree(pool).await?;
    out.held = tree.len();
    for (path, id) in paths(&tree) {
        for dashboard in dashboards::list(pool, id).await? {
            out.titles.insert((path.clone(), dashboard.title));
        }
        out.folders.entry(path).or_insert(id);
    }
    let paths = by_id(&tree);
    for (folder_id, title) in trash::dashboard_titles(pool).await? {
        if let Some(path) = paths.get(&folder_id) {
            out.titles.insert((path.clone(), title));
        }
    }
    held_questions(pool, &paths, &mut out).await?;
    Ok(out)
}

fn by_id(tree: &FolderTree) -> HashMap<i64, FolderPath> {
    paths(tree)
        .into_iter()
        .map(|(path, id)| (id, path))
        .collect()
}

/// The saved questions by their folder's path, those in the trash after the
/// rest. The SQL of the rest is read one by one, since a list carries none.
async fn held_questions(
    pool: &SqlitePool,
    paths: &HashMap<i64, FolderPath>,
    out: &mut Existing,
) -> Result<(), StoreError> {
    let folder_ids: Vec<i64> = paths.keys().copied().collect();
    let saved = questions::list(pool, &folder_ids).await?;
    out.saved = saved.len();
    for summary in saved {
        let Some(path) = paths.get(&summary.folder_id) else {
            continue;
        };
        let held = HeldQuestion {
            id: summary.id,
            title: summary.title,
            project_id: summary.project_id,
            sql: questions::get(pool, summary.id).await?.sql_query,
            trashed: false,
        };
        out.questions.entry(path.clone()).or_default().push(held);
    }
    for question in trash::questions(pool).await? {
        let Some(path) = paths.get(&question.folder_id) else {
            continue;
        };
        out.saved += 1;
        let held = HeldQuestion {
            id: question.id,
            title: question.title,
            project_id: question.project_id,
            sql: question.sql_query,
            trashed: true,
        };
        out.questions.entry(path.clone()).or_default().push(held);
    }
    Ok(())
}

/// Every folder with its path, each before what is in it, siblings in the
/// order the sidebar shows them.
pub(crate) fn paths(tree: &FolderTree) -> Vec<(FolderPath, i64)> {
    let mut out = Vec::new();
    // Last in, first out, so each level goes in backwards.
    let mut next: Vec<_> = tree.roots().map(|f| (vec![f.name.clone()], f.id)).collect();
    next.reverse();
    while let Some((path, id)) = next.pop() {
        let under = tree.children(id).map(|folder| {
            let mut below = path.clone();
            below.push(folder.name.clone());
            (below, folder.id)
        });
        let mut under: Vec<_> = under.collect();
        under.reverse();
        next.extend(under);
        out.push((path, id));
    }
    out
}

/// Writes the folders, the saved questions mijhar lacks and then every
/// planned dashboard, whose cards take the ids the questions got.
pub(crate) async fn apply(
    pool: &SqlitePool,
    plan: &mut Plan,
    existing: &Existing,
) -> Result<(), StoreStepError> {
    let folder_ids = create_folders(pool, &plan.folders.planned, existing).await?;
    let question_ids = create_questions(pool, &plan.questions.planned, &folder_ids).await?;
    for planned in &mut plan.dashboards {
        let folder_id = folder_ids
            .get(&planned.folder)
            .ok_or(StoreError::NotFound)?;
        let tabbed = planned.tabs.iter_mut().flat_map(|tab| &mut tab.widgets);
        place(planned.widgets.iter_mut().chain(tabbed), &question_ids)?;
        write_dashboard(pool, *folder_id, planned).await?;
    }
    write_labels(pool, plan).await
}

/// One transaction each. Returns the id each placeholder got.
async fn create_questions(
    pool: &SqlitePool,
    planned: &[PlannedQuestion],
    folder_ids: &HashMap<FolderPath, i64>,
) -> Result<HashMap<i64, i64>, StoreError> {
    let mut ids = HashMap::new();
    for question in planned.iter().filter(|question| question.id < 0) {
        let content = &question.content;
        let input = QuestionInput {
            folder_id: *folder_ids
                .get(&question.folder)
                .ok_or(StoreError::NotFound)?,
            project_id: content.project_id.ok_or(StoreError::InvalidInput)?,
            title: content.title.clone(),
            chart_type: content.chart_type,
            sql_query: content.sql_query.clone(),
            builder: content.builder.clone(),
            rows_sql: content.rows_sql.clone(),
            visual_config: content.visual_config.clone(),
            filters: question.filters.clone(),
        };
        ids.insert(question.id, questions::create(pool, &input).await?.id);
    }
    Ok(ids)
}

/// Turns each card's placeholder into the id of its question.
fn place<'a>(
    widgets: impl Iterator<Item = &'a mut WidgetInput>,
    question_ids: &HashMap<i64, i64>,
) -> Result<(), StoreError> {
    for widget in widgets {
        if let Some(placeholder) = widget.question_id.filter(|id| *id < 0) {
            let id = question_ids.get(&placeholder).ok_or(StoreError::NotFound)?;
            widget.question_id = Some(*id);
        }
    }
    Ok(())
}

/// Makes the folders mijhar lacks, parents first, all of them before any
/// dashboard. Each goes after the ones already in its parent, so the order
/// the admin gave those stays.
async fn create_folders(
    pool: &SqlitePool,
    wanted: &[PlannedFolder],
    existing: &Existing,
) -> Result<HashMap<FolderPath, i64>, StoreStepError> {
    let mut ids = existing.folders.clone();
    let tree = folders::tree(pool).await?;
    let mut places = HashMap::new();
    for folder in wanted {
        if ids.contains_key(&folder.path) {
            continue;
        }
        let Some((name, above)) = folder.path.split_last() else {
            continue;
        };
        let parent_id = match above {
            [] => None,
            above => Some(*ids.get(above).ok_or(StoreError::NotFound)?),
        };
        let place = places
            .entry(parent_id)
            .or_insert_with(|| next_place(&tree, parent_id));
        let input = FolderInput {
            parent_id,
            name: name.clone(),
            sort_order: *place,
        };
        *place = place.saturating_add(1);
        let made = folders::create(pool, &input).await?;
        ids.insert(folder.path.clone(), made.id);
    }
    Ok(ids)
}

/// The place after the last folder in `parent`.
fn next_place(tree: &FolderTree, parent: Option<i64>) -> i64 {
    let last = match parent {
        Some(id) => tree.children(id).map(|f| f.sort_order).max(),
        None => tree.roots().map(|f| f.sort_order).max(),
    };
    last.map_or(0, |last| last.saturating_add(1))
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
