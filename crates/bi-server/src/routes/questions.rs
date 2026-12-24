//! `/questions`: the saved questions of the folders a user sees, read here
//! and run in `run`. Writing them is `/admin/questions`.

#[cfg(test)]
mod field_tests;
pub(crate) mod metric;
pub(crate) mod model_source;
mod run;
#[cfg(test)]
mod tests;

use axum::Json;
use axum::extract::State;
use axum::response::{IntoResponse, Response};
use bi_store::StoreError;
use bi_store::builder::BuilderDef;
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Project, Question, Role, UserPermissions};
use bi_store::repos::questions::{self, QuestionDashboard, QuestionSummary};
use bi_store::repos::{folders, locks, permissions, projects, trash};
use futures_util::TryStreamExt;
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;
use std::collections::BTreeMap;

pub use self::run::{export, run, values};
use crate::auth::BrowserAccess;
use crate::dates::timestamp;
use crate::error::AppError;
use crate::rbac::content::ContentAccess;
use crate::rbac::locks::{Lock, question_lock};
use crate::rbac::{self, FolderAccess, Reader};
use crate::routes::access::{grants_and_folders, listed_folders};
use crate::routes::admin::dashboards::FilterBody;
use crate::routes::catalog::source;
use crate::routes::input::{PathParams, QueryParams};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct SummaryBody {
    id: i64,
    folder_id: i64,
    title: String,
    chart_type: ChartType,
    project_id: i64,
    updated_at: String,
    /// Includes folder-hidden and trashed boards, excluding denied sources.
    dashboard_count: i64,
}

impl From<QuestionSummary> for SummaryBody {
    fn from(question: QuestionSummary) -> Self {
        Self {
            id: question.id,
            folder_id: question.folder_id,
            title: question.title,
            chart_type: question.chart_type,
            project_id: question.project_id,
            updated_at: timestamp(question.updated_at),
            dashboard_count: question.dashboard_count,
        }
    }
}

/// A question as its page reads it.
#[derive(Debug, Serialize)]
pub struct QuestionView {
    id: i64,
    folder_id: i64,
    title: String,
    chart_type: ChartType,
    project_id: i64,
    /// `sql_query`, `rows_sql` and `builder` are left out as on a card, by the
    /// rule of the question's folder.
    #[serde(skip_serializing_if = "Option::is_none")]
    sql_query: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    rows_sql: Option<Option<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    builder: Option<Option<BuilderDef>>,
    visual_config: VisualConfig,
    filters: Vec<FilterBody>,
    can_build: bool,
    /// Why a builder may not change it; `null` for anyone else.
    lock: Option<Lock>,
    /// The dashboards showing it that the user sees, and how many others do.
    dashboards: Vec<DashboardRef>,
    hidden_dashboards: usize,
    /// Dashboards in the trash that show it, which keeps it from being
    /// deleted. They are neither named nor counted as hidden.
    trashed_dashboards: usize,
}

#[derive(Debug, Serialize)]
struct DashboardRef {
    id: i64,
    folder_id: i64,
    title: String,
}

impl From<QuestionDashboard> for DashboardRef {
    fn from(dashboard: QuestionDashboard) -> Self {
        Self {
            id: dashboard.id,
            folder_id: dashboard.folder_id,
            title: dashboard.title,
        }
    }
}

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ListParams {
    folder_id: Option<i64>,
    model_source_id: Option<i64>,
    project_id: Option<i64>,
}

/// Resolve one eligible source for the picker or list the visible questions.
pub async fn list(
    browser: BrowserAccess,
    State(state): State<AppState>,
    QueryParams(params): QueryParams<ListParams>,
) -> Result<Response, AppError> {
    match (params.model_source_id, params.project_id, params.folder_id) {
        (Some(id), Some(project), Some(folder)) => {
            // An edit lock can change without revoking the read session.
            let revision = trash::access_revision(&state.pool).await?;
            let source = source::for_author(&state, &browser, id, project, folder)
                .await
                .map_err(|_| StoreError::NotFound)?;
            if trash::access_revision(&state.pool).await? != revision {
                return Err(StoreError::NotFound.into());
            }
            return deliver_model_fields(&state.pool, browser, source.columns).await;
        }
        (None, None, _) => {}
        _ => return Err(AppError::InvalidInput),
    }
    let user = &browser.user;
    let pool = &state.pool;
    let perms = permissions::for_user(pool, user.id).await?;
    let tree = folders::tree(pool).await?;
    let access = FolderAccess::new(user.role, &perms, &tree);
    let folder_ids: Vec<i64> = match params.folder_id {
        Some(id) => {
            tree.get(id).ok_or(StoreError::NotFound)?;
            if !access.sees(id) {
                return Err(AppError::Forbidden);
            }
            vec![id]
        }
        None => listed_folders(&tree, &access)
            .into_iter()
            .map(|folder| folder.id)
            .filter(|&id| access.sees(id))
            .collect(),
    };
    let content = ContentAccess::load(pool, user.role, &perms).await?;
    let mut found = questions::list(pool, &folder_ids).await?;
    found.retain(|q| content.question(q.id));
    if !perms.field_sources.is_empty() && !found.is_empty() {
        count_boards(pool, &content, &mut found).await?;
    }
    let answer: Vec<_> = found.into_iter().map(SummaryBody::from).collect();
    browser.deliver(pool, Json(answer).into_response()).await
}

/// Stamps are evidence for the server, never fields for the picker.
pub(super) async fn deliver_model_fields(
    pool: &SqlitePool,
    browser: BrowserAccess,
    outputs: Vec<source::Output>,
) -> Result<Response, AppError> {
    #[derive(Serialize)]
    struct Fields {
        columns: Vec<model_source::Field>,
    }

    let columns = outputs
        .into_iter()
        .map(|field| model_source::Field {
            name: field.name,
            data_type: field.data_type,
        })
        .collect();
    browser
        .deliver(pool, Json(Fields { columns }).into_response())
        .await
        .map_err(|_| StoreError::NotFound.into())
}

// The store's totals include every board. Stream distinct placements once,
// keeping only counters for the questions already in the bounded list.
async fn count_boards(
    pool: &SqlitePool,
    content: &ContentAccess,
    found: &mut [QuestionSummary],
) -> Result<(), StoreError> {
    let mut counts: BTreeMap<_, _> = found
        .iter_mut()
        .map(|q| {
            q.dashboard_count = 0;
            (q.id, &mut q.dashboard_count)
        })
        .collect();
    let mut pairs = sqlx::query_as::<_, (i64, i64)>(
        "SELECT DISTINCT question_id, dashboard_id FROM widgets WHERE question_id IS NOT NULL",
    )
    .fetch(pool);
    while let Some((question, board)) = pairs.try_next().await? {
        if content.dashboard(board)
            && let Some(count) = counts.get_mut(&question)
        {
            **count += 1;
        }
    }
    Ok(())
}

pub async fn get(
    browser: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    let user = &browser.user;
    let (perms, access) = grants_and_folders(&state.pool, user.role, user.id).await?;
    let question = open(&state, &access, id).await?;
    let answer = view(&state, (user.role, &perms, &access), question).await?;
    browser
        .deliver(&state.pool, Json(answer).into_response())
        .await
}

/// A question the user sees. A missing one, and a card's own, are `404`; one
/// in a folder they do not see is `403`.
async fn open(state: &AppState, access: &FolderAccess, id: i64) -> Result<Question, AppError> {
    let question = questions::get(&state.pool, id).await?;
    if !access.sees(question.folder_id) {
        return Err(AppError::Forbidden);
    }
    Ok(question)
}

/// The same source restrictions and edit locks apply before reading a model.
async fn read_access(
    state: &AppState,
    (role, perms, access): (Role, &UserPermissions, &FolderAccess),
    question: &Question,
) -> Result<(ContentAccess, Reader, Option<Lock>), AppError> {
    let content = ContentAccess::load(&state.pool, role, perms).await?;
    if !content.question(question.id) {
        return Err(AppError::Forbidden);
    }
    let reader = rbac::reader(role, access, question.folder_id);
    // What locks a builder out is read for a builder alone.
    let lock = match reader {
        Reader::Builder => {
            let set = locks::of_question(&state.pool, question.id).await?;
            question_lock(role, &set)
        }
        Reader::Admin | Reader::Viewer => None,
    };
    Ok((content, reader, lock))
}

/// Authorize the saved source separately from reading its page. The caller
/// must still check the definition against this project's catalog.
pub(crate) async fn model_source_for(
    state: &AppState,
    browser: &BrowserAccess,
    id: i64,
    project_id: i64,
    folder_id: i64,
) -> Result<(Project, BuilderDef), AppError> {
    let pool = &state.pool;
    let user = &browser.user;
    let (perms, access) = grants_and_folders(pool, user.role, user.id).await?;
    if !access.builds(folder_id) || !rbac::authors_questions(user.role, &perms, project_id) {
        return Err(StoreError::NotFound.into());
    }
    folders::get(pool, folder_id).await?;
    let question = open(state, &access, id)
        .await
        .map_err(|_| StoreError::NotFound)?;
    let (content, reader, lock) = read_access(state, (user.role, &perms, &access), &question)
        .await
        .map_err(|_| StoreError::NotFound)?;
    if reader == Reader::Viewer
        || lock.is_some()
        || (!perms.field_sources.is_empty()
            && !questions::all_placements_match(pool, id, |board| content.dashboard(board)).await?)
    {
        return Err(StoreError::NotFound.into());
    }
    let project = projects::get(pool, project_id).await?;
    let def = model_source::definition(question, &project).ok_or(StoreError::NotFound)?;
    browser
        .recheck(pool)
        .await
        .map_err(|_| StoreError::NotFound)?;
    Ok((project, def))
}

/// The question as it is answered to this user, who sees it.
pub(crate) async fn view(
    state: &AppState,
    (role, perms, access): (Role, &UserPermissions, &FolderAccess),
    question: Question,
) -> Result<QuestionView, AppError> {
    let (content, reader, lock) = read_access(state, (role, perms, access), &question).await?;
    let reads_sql = |database| rbac::reads_sql(role, perms, reader, database);
    let mut on = questions::dashboards_of(&state.pool, question.id).await?;
    if on.trashed > 0 && !perms.field_sources.is_empty() {
        on.trashed = allowed_trash(&state.pool, &content, question.id).await?;
    }
    let (shown, hidden): (Vec<_>, Vec<_>) = on
        .dashboards
        .into_iter()
        .filter(|dashboard| content.dashboard(dashboard.id))
        .partition(|dashboard| access.sees(dashboard.folder_id));
    let sql = reads_sql(Some(question.project_id));
    let show_builder = reader != Reader::Viewer
        && (sql
            || crate::rbac::structured_card(
                question.builder.as_ref(),
                question.rows_sql.is_some(),
            ));
    Ok(QuestionView {
        id: question.id,
        folder_id: question.folder_id,
        title: question.title,
        chart_type: question.chart_type,
        project_id: question.project_id,
        sql_query: sql.then_some(question.sql_query),
        rows_sql: sql.then_some(question.rows_sql),
        builder: show_builder.then_some(question.builder),
        // A standalone question has no source dashboard to authorize a link.
        visual_config: VisualConfig {
            board_link: None,
            ..question.visual_config
        },
        filters: question
            .filters
            .into_iter()
            .map(|filter| FilterBody::new(filter, |id| reads_sql(Some(id))))
            .collect(),
        can_build: reader != Reader::Viewer,
        lock,
        dashboards: shown.into_iter().map(DashboardRef::from).collect(),
        hidden_dashboards: hidden.len(),
        trashed_dashboards: on.trashed,
    })
}

// dashboards_of returns only an aggregate for trash, without ids to authorize.
async fn allowed_trash(
    pool: &SqlitePool,
    content: &ContentAccess,
    question: i64,
) -> Result<usize, StoreError> {
    let mut boards = sqlx::query_scalar::<_, i64>(
        "SELECT id FROM dashboards_all WHERE trashed_at IS NOT NULL AND id IN
         (SELECT dashboard_id FROM widgets WHERE question_id = ?)",
    )
    .bind(question)
    .fetch(pool);
    let mut count = 0;
    while let Some(id) = boards.try_next().await? {
        if content.dashboard(id) {
            count += 1;
        }
    }
    Ok(count)
}
