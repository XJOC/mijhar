//! `/questions`: the saved questions of the folders a user sees, read here
//! and run in `run`. Writing them is `/admin/questions`.

mod run;
#[cfg(test)]
mod tests;

use axum::Json;
use axum::extract::State;
use bi_store::StoreError;
use bi_store::builder::BuilderDef;
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Question, Role, UserPermissions};
use bi_store::repos::questions::{self, QuestionDashboard, QuestionSummary};
use bi_store::repos::{folders, locks, permissions};
use serde::{Deserialize, Serialize};

pub use self::run::{run, values};
use crate::auth::CurrentUser;
use crate::dates::timestamp;
use crate::error::AppError;
use crate::rbac::locks::{Lock, question_lock};
use crate::rbac::{self, FolderAccess, Reader};
use crate::routes::access::{grants_and_folders, listed_folders};
use crate::routes::admin::dashboards::FilterBody;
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
    /// Every dashboard that shows it, the user's to see or not.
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
}

/// The questions of the folders the user sees, or of one of them.
pub async fn list(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    QueryParams(params): QueryParams<ListParams>,
) -> Result<Json<Vec<SummaryBody>>, AppError> {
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
    let found = questions::list(pool, &folder_ids).await?;
    Ok(Json(found.into_iter().map(SummaryBody::from).collect()))
}

pub async fn get(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Json<QuestionView>, AppError> {
    let (perms, access) = grants_and_folders(&state.pool, user.role, user.id).await?;
    let question = open(&state, &access, id).await?;
    let answer = view(&state, (user.role, &perms, &access), question).await?;
    Ok(Json(answer))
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

/// The question as it is answered to this user, who sees it.
pub(crate) async fn view(
    state: &AppState,
    (role, perms, access): (Role, &UserPermissions, &FolderAccess),
    question: Question,
) -> Result<QuestionView, AppError> {
    let reader = rbac::reader(role, access, question.folder_id);
    let reads_sql = |database| rbac::reads_sql(role, perms, reader, database);
    // What locks a builder out is read for a builder alone.
    let lock = match reader {
        Reader::Builder => {
            let set = locks::of_question(&state.pool, question.id).await?;
            question_lock(role, &set)
        }
        Reader::Admin | Reader::Viewer => None,
    };
    let on = questions::dashboards_of(&state.pool, question.id).await?;
    let (shown, hidden): (Vec<_>, Vec<_>) = on
        .dashboards
        .into_iter()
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
        visual_config: question.visual_config,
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
