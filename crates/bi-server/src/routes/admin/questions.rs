//! `/admin/questions`: making, changing and deleting saved questions. A
//! question passes the checks of a card and its filters those of a
//! dashboard's. A builder does all of it in the folders they build in, writing
//! SQL on the databases they use (`widgets::build`), under the question's
//! lock.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::builder::BuilderDef;
use bi_store::json_fields::{DashboardFilter, VisualConfig};
use bi_store::models::{ChartType, Question};
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::{locks, trash};
use serde::Deserialize;

use crate::error::AppError;
use crate::rbac::content::ContentAccess;
use crate::rbac::locks::{question_filters_locked, question_lock, require_unlocked};
use crate::routes::admin::dashboards::{
    filters_fit, folder_must_exist, keep_values_queries, values_queries_name_known_projects,
};
use crate::routes::admin::widgets::build::{
    Saved, card_database, kept_card, writes_query, written_card,
};
use crate::routes::admin::widgets::{WidgetUpdate, project_must_exist};
use crate::routes::build::BuildUser;
use crate::routes::input::{JsonBody, PathParams, require};
use crate::routes::questions::{QuestionView, view};
use crate::state::AppState;

/// The body of both create and update.
#[derive(Debug, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct QuestionBody {
    folder_id: i64,
    title: String,
    chart_type: ChartType,
    pub(super) project_id: i64,
    sql_query: String,
    #[serde(default)]
    builder: Option<BuilderDef>,
    #[serde(default)]
    rows_sql: Option<String>,
    visual_config: VisualConfig,
    filters: Vec<DashboardFilter>,
}

impl QuestionBody {
    /// The folder, the filters, and the rest as a card's content, which the
    /// card checks read.
    pub(super) fn split(self) -> (i64, Vec<DashboardFilter>, WidgetUpdate) {
        let content = WidgetUpdate {
            title: self.title,
            chart_type: self.chart_type,
            sql_query: self.sql_query,
            visual_config: self.visual_config,
            // A question has no place: any that passes the card checks.
            position: 0,
            width: 2,
            height: 2,
            project_id: Some(self.project_id),
            tab_id: None,
            body: None,
            rows_sql: self.rows_sql,
            builder: self.builder,
        };
        (self.folder_id, self.filters, content)
    }
}

/// The checks of a card and of a dashboard's filters, on a question that is
/// not a text card, naming a folder and databases that exist.
async fn checked(
    state: &AppState,
    folder_id: i64,
    filters: Vec<DashboardFilter>,
    content: WidgetUpdate,
) -> Result<QuestionInput, AppError> {
    let input = validated_fields(folder_id, filters, content)?;
    folder_must_exist(state, folder_id).await?;
    project_must_exist(state, input.project_id).await?;
    values_queries_name_known_projects(state, &input.filters).await?;
    Ok(input)
}

pub(super) fn validated_fields(
    folder_id: i64,
    filters: Vec<DashboardFilter>,
    content: WidgetUpdate,
) -> Result<QuestionInput, AppError> {
    require(!content.chart_type.is_text())?;
    let card = content.validate()?;
    // An opening selection belongs to the dashboard, not its shared question.
    require(filters_fit(&filters) && filters.iter().all(|f| f.default_values.is_empty()))?;
    let project_id = card.project_id.ok_or(AppError::InvalidInput)?;
    Ok(QuestionInput {
        folder_id,
        project_id,
        title: card.title,
        chart_type: card.chart_type,
        sql_query: card.sql_query,
        builder: card.builder,
        rows_sql: card.rows_sql,
        visual_config: card.visual_config,
        filters,
    })
}

/// The saved question as the routes answer it to whoever saved it.
async fn answer(
    state: &AppState,
    user: &BuildUser,
    question: Question,
) -> Result<Json<QuestionView>, AppError> {
    let reader = (user.user.role, user.perms(), user.access());
    Ok(Json(view(state, reader, question).await?))
}

pub(super) fn require_admin_sources(
    user: &BuildUser,
    project: i64,
    filters: &[DashboardFilter],
) -> Result<(), AppError> {
    super::widgets::require_admin_source(user, Some(project))?;
    user.require_values_databases(filters)
}

/// Unprotected sources still allow redacted edits under the existing SQL locks.
fn require_protected_sources(
    user: &BuildUser,
    project: i64,
    filters: &[DashboardFilter],
) -> Result<(), AppError> {
    let queries = filters
        .iter()
        .filter_map(|filter| filter.values_query.as_ref());
    let mut sources = std::iter::once(project).chain(queries.map(|query| query.project_id));
    if sources.any(|id| user.perms().field_sources.contains_key(&id) && !user.uses(id)) {
        return Err(AppError::Forbidden);
    }
    Ok(())
}

/// A shared edit affects even placements outside the question folder. Their
/// source restrictions apply independently of who can open those folders.
async fn writable(state: &AppState, user: &BuildUser, id: i64) -> Result<Question, AppError> {
    let access = ContentAccess::load(&state.pool, user.user.role, user.perms()).await?;
    if !access.question(id) {
        return Err(AppError::Forbidden);
    }
    let saved = questions::get(&state.pool, id).await?;
    user.require_folder(saved.folder_id)?;
    require_protected_sources(user, saved.project_id, &saved.filters)?;
    if !questions::all_placements_match(&state.pool, id, |board| access.dashboard(board)).await? {
        return Err(AppError::Forbidden);
    }
    Ok(saved)
}

pub async fn create(
    user: BuildUser,
    State(state): State<AppState>,
    JsonBody(body): JsonBody<QuestionBody>,
) -> Result<(StatusCode, Json<QuestionView>), AppError> {
    let project_id = body.project_id;
    require_protected_sources(&user, project_id, &body.filters)?;
    let (folder_id, mut filters, mut content) = body.split();
    if user.is_admin() {
        require_admin_sources(&user, project_id, &filters)?;
    } else {
        user.require_folder(folder_id)?;
        let database = card_database(&state, &user, &content).await?;
        keep_values_queries(&user, &mut filters, &[])?;
        content = written_card(&user, content, database.as_ref(), None)?;
    }
    let input = checked(&state, folder_id, filters, content).await?;
    let question = questions::create_at(&state.pool, &input, user.revision()).await?;
    Ok((StatusCode::CREATED, answer(&state, &user, question).await?))
}

pub async fn update(
    user: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<QuestionBody>,
) -> Result<Json<QuestionView>, AppError> {
    let saved = writable(&state, &user, id).await?;
    let project_id = body.project_id;
    require_protected_sources(&user, project_id, &body.filters)?;
    let (folder_id, mut filters, mut content) = body.split();
    if user.is_admin() {
        require_admin_sources(&user, saved.project_id, &saved.filters)?;
        require_admin_sources(&user, project_id, &filters)?;
    } else {
        (filters, content) = edited(&state, &user, &saved, folder_id, filters, content).await?;
    }
    let input = checked(&state, folder_id, filters, content).await?;
    let (question, cards) = questions::update_at(&state.pool, id, &input, user.revision()).await?;
    state.cache.forget_widgets(cards);
    answer(&state, &user, question).await
}

/// A change of `saved` by someone who is not an admin: building in its folder
/// and the new one, under the lock, and on a database they do not use the
/// title and the looks alone.
async fn edited(
    state: &AppState,
    user: &BuildUser,
    saved: &Question,
    folder_id: i64,
    mut filters: Vec<DashboardFilter>,
    content: WidgetUpdate,
) -> Result<(Vec<DashboardFilter>, WidgetUpdate), AppError> {
    user.require_folder(folder_id)?;
    let held = Saved::from(saved);
    let writes = writes_query(user, &held, &content)?;
    let database = if writes {
        card_database(state, user, &content).await?
    } else {
        None
    };
    let set = locks::of_question(&state.pool, saved.id).await?;
    require_unlocked(question_lock(user.user.role, &set).is_some())?;
    require_unlocked(!writes && folder_id != saved.folder_id)?;
    require_unlocked(question_filters_locked(
        user.user.role,
        user.perms(),
        writes,
        &saved.filters,
        &filters,
    ))?;
    keep_values_queries(user, &mut filters, &saved.filters)?;
    let content = if writes {
        written_card(user, content, database.as_ref(), Some(held))?
    } else {
        kept_card(content, held)?
    };
    Ok((filters, content))
}

/// Moves it to the trash (`routes::admin::trash`). One that a card shows is
/// `question_in_use`.
pub async fn delete(
    user: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    writable(&state, &user, id).await?;
    trash::trash_question_at(&state.pool, id, user.revision()).await?;
    Ok(StatusCode::NO_CONTENT)
}
