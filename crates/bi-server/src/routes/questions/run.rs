//! A saved question run from its own page, for the screen or as a file: its
//! folder and its database through `rbac`, its own filters, no cache, and a
//! log row of source `question`, or `export` for a file.

use axum::extract::State;
use axum::response::Response;
use bi_engine::executor::{Format, Query};
use bi_engine::source::ProjectSource;
use bi_store::StoreError;
use bi_store::json_fields::VisualConfig;
use bi_store::models::{Project, QuerySource, Question, User};
use bi_store::repos::projects;

use super::open;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
use crate::query::log::RunContext;
use crate::query::slot::hold;
use crate::query::{self, json_output};
use crate::rbac::content::ContentAccess;
use crate::rbac::{self, FolderAccess};
use crate::routes::access::grants_and_folders;
use crate::routes::export::result::{self, Asked, FileFormat, FileName};
use crate::routes::filter_values::read_list;
use crate::routes::input::{JsonBody, PathParams, require};
use crate::routes::widgets::{RunBody, analytics};
use crate::state::AppState;

pub async fn run(
    browser: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<RunBody>,
) -> Result<Response, AppError> {
    let ready = Ready::check(&state, &browser.user, id, &body).await?;
    let vars = filters::variables(&ready.question.filters, &ready.values)?;
    let query = Query {
        sql: &ready.question.sql_query,
        vars: &vars,
        format: Format::Json,
    };
    let run = RunContext {
        user_id: Some(browser.user.id),
        project_id: ready.source.id,
        widget_id: None,
        source: QuerySource::Question,
    };
    let slot = state.slots.take().await?;
    ready.recheck(&state, &browser).await?;
    let output = query::run_logged(&state, &ready.source, &query, run).await;
    ready.recheck(&state, &browser).await?;
    let output = output?;
    if let Some(visual) = ready.pivot() {
        require(!output.truncated)?;
        query::pivot::check(visual, &output.chunks)?;
    }
    browser
        .deliver(&state.pool, hold(json_output(output), slot))
        .await
}

/// Whoever may run the question may take its result as a file.
pub async fn export(
    browser: BrowserAccess,
    State(state): State<AppState>,
    PathParams((id, format)): PathParams<(i64, FileFormat)>,
    JsonBody(body): JsonBody<RunBody>,
) -> Result<Response, AppError> {
    let ready = Ready::check(&state, &browser.user, id, &body).await?;
    let question = &ready.question;
    let asked = Asked {
        sql: &question.sql_query,
        vars: &filters::variables(&question.filters, &ready.values)?,
        pivot: ready.pivot(),
    };
    let name = FileName {
        stem: &format!("question-{id}"),
        sheet: &question.title,
    };
    let slot = state.slots.take().await?;
    ready.recheck(&state, &browser).await?;
    let file = result::file(&state, &browser, slot, &ready.source, asked, (name, format)).await;
    ready.recheck(&state, &browser).await?;
    browser.deliver(&state.pool, file?).await
}

/// A question this user may run, with its database and its filter values.
struct Ready {
    question: Question,
    database: Project,
    source: ProjectSource,
    values: FilterValues,
}

impl Ready {
    async fn check(
        state: &AppState,
        user: &User,
        id: i64,
        body: &RunBody,
    ) -> Result<Self, AppError> {
        let (question, access) = open_for_run(state, user, id).await?;
        let database = projects::get(&state.pool, question.project_id).await?;
        rbac::run_check(user.role, &access, question.folder_id, Some(&database))?;
        let mut source = query::runnable_source(state, &database)?;
        analytics::prepare_question(&question, &mut source)?;
        let values = filters::resolve_today(state, &question.filters, &body.filters)?;
        Ok(Self {
            question,
            database,
            source,
            values,
        })
    }

    fn pivot(&self) -> Option<&VisualConfig> {
        let visual = &self.question.visual_config;
        visual.pivot_levels.is_some().then_some(visual)
    }

    // A pivot's rows are checked against the grouping they were read with.
    async fn recheck(&self, state: &AppState, browser: &BrowserAccess) -> Result<(), AppError> {
        let current = reopen(state, browser, self.question.id).await?;
        if self.pivot().is_some() {
            let database = projects::get(&state.pool, self.database.id).await?;
            if current != self.question || database != self.database {
                return Err(AppError::Conflict);
            }
        }
        Ok(())
    }
}

/// The list of values of one of the question's filters, as a dashboard's is
/// read, and never cached.
pub async fn values(
    browser: BrowserAccess,
    State(state): State<AppState>,
    PathParams((id, name)): PathParams<(i64, String)>,
) -> Result<Response, AppError> {
    let user = &browser.user;
    let (question, access) = open_for_run(&state, user, id).await?;
    let list = question
        .filters
        .into_iter()
        .find(|filter| filter.name == name)
        .and_then(|filter| filter.values_query)
        .ok_or(StoreError::NotFound)?;
    let database = projects::get(&state.pool, list.project_id).await?;
    rbac::run_check(user.role, &access, question.folder_id, Some(&database))?;
    let source = query::values_source(&state, &database)?;
    let run = RunContext {
        user_id: Some(user.id),
        project_id: database.id,
        widget_id: None,
        source: QuerySource::Question,
    };
    let slot = state.slots.take().await?;
    reopen(&state, &browser, id).await?;
    let output = read_list(&state, &source, &list.sql, run).await;
    reopen(&state, &browser, id).await?;
    browser
        .deliver(&state.pool, hold(json_output(output?), slot))
        .await
}

/// The question as it is after a wait. Moving or deleting it does not end the
/// session's access, so the question is opened again beside the session.
async fn reopen(state: &AppState, browser: &BrowserAccess, id: i64) -> Result<Question, AppError> {
    let (question, _) = open_for_run(state, &browser.user, id).await?;
    browser.recheck(&state.pool).await?;
    Ok(question)
}

// Preserve 404 for a card's private question, and authorize the whole saved
// question before looking up even the name of a filter.
async fn open_for_run(
    state: &AppState,
    user: &User,
    id: i64,
) -> Result<(Question, FolderAccess), AppError> {
    let (perms, access) = grants_and_folders(&state.pool, user.role, user.id).await?;
    let question = open(state, &access, id).await?;
    if !ContentAccess::load(&state.pool, user.role, &perms)
        .await?
        .question(id)
    {
        return Err(AppError::Forbidden);
    }
    require(question.visual_config.period.is_none())?;
    Ok((question, access))
}
