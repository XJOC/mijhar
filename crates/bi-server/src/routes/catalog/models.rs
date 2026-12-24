//! Authoring metadata only. Publication requires an administrator's review
//! of the current builder, its actual outputs and every saved dependency.

mod definition;
mod impact;
#[cfg(test)]
mod publication_tests;
mod sample;
#[cfg(test)]
mod tests;

use axum::Json;
use axum::body::Body;
use axum::extract::State;
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use bi_store::StoreError;
use bi_store::repos::catalog::{self, Model, ModelDefinition};
use bi_store::repos::{folders, locks, projects, questions, trash};
use futures_util::{StreamExt, stream};
use serde::Serialize;
use sqlx::{Sqlite, SqlitePool, Transaction};

use self::impact::Impact;
use super::source::Source;
use super::{Apply, ModelDraft, ModelsQuery, Stop, review, source};
use crate::auth::{AdminAccess, BrowserAccess};
use crate::error::AppError;
use crate::query::{cache, slot::hold};
use crate::rbac::content::ContentAccess;
use crate::rbac::locks::{question_lock, require_unlocked};
use crate::rbac::{self, is_admin};
use crate::routes::access::grants_and_folders;
use crate::routes::build::BuildUser;
use crate::routes::input::{JsonBody, QueryParams, require};
use crate::routes::questions::{model_source, model_source_for};
use crate::routes::widgets::checked_slot;
use crate::state::AppState;

pub(crate) async fn list(
    browser: BrowserAccess,
    State(state): State<AppState>,
    QueryParams(query): QueryParams<ModelsQuery>,
) -> Result<Response, AppError> {
    require(query.project_id > 0 && query.folder_id > 0)?;
    let pool = &state.pool;
    let user = &browser.user;
    let revision = trash::access_revision(pool).await?;
    let (perms, access) = grants_and_folders(pool, user.role, user.id).await?;
    if !access.builds(query.folder_id)
        || !rbac::authors_questions(user.role, &perms, query.project_id)
    {
        return Err(StoreError::NotFound.into());
    }
    folders::get(pool, query.folder_id).await?;
    if !projects::get(pool, query.project_id).await?.is_active {
        return Err(StoreError::NotFound.into());
    }

    // Encode one definition at a time so we never allocate another full
    // catalog while waiting to deliver up to 500 definitions of 64 KiB.
    let mut chunks = Vec::new();
    for model in catalog::models(pool, query.project_id).await? {
        if !model.active && !is_admin(user.role) {
            continue;
        }
        let visible = match readable(&state, &browser, query.folder_id, model).await {
            Ok(model) => public_model(model),
            Err(AppError::Store(StoreError::NotFound) | AppError::Conflict) => continue,
            Err(error) => return Err(error),
        };
        let mut chunk = vec![if chunks.is_empty() { b'[' } else { b',' }];
        serde_json::to_writer(&mut chunk, &visible)
            .map_err(|_| AppError::Internal("cannot encode catalog model"))?;
        chunks.push(chunk);
    }
    if let Some(last) = chunks.last_mut() {
        last.push(b']');
    } else {
        chunks.push(b"[]".to_vec());
    }
    if trash::access_revision(pool).await? != revision {
        return Err(StoreError::NotFound.into());
    }
    let response = guarded_list(pool.clone(), revision, chunks);
    browser.deliver(pool, response).await
}

// An edit lock can change without invalidating an ordinary read session.
fn guarded_list(pool: SqlitePool, revision: i64, chunks: Vec<Vec<u8>>) -> Response {
    let body = Body::from_stream(stream::iter(chunks).then(move |chunk| {
        let pool = pool.clone();
        async move {
            if trash::access_revision(&pool).await? != revision {
                return Err(StoreError::NotFound);
            }
            Ok(chunk)
        }
    }));
    ([(header::CONTENT_TYPE, "application/json")], body).into_response()
}

async fn readable(
    state: &AppState,
    browser: &BrowserAccess,
    folder: i64,
    mut model: Model,
) -> Result<Model, AppError> {
    let id = model.question_id;
    let project = model.project_id;
    if is_admin(browser.user.role) {
        // Repair needs the previous keys even for a withdrawn or lost output.
        model_source_for(state, browser, id, project, folder).await?;
    } else {
        let source = source::for_author(state, browser, id, project, folder).await?;
        model.definition.fields = source.available(&model)?;
    }
    Ok(model)
}

fn public_model(mut model: Model) -> Model {
    model.definition.row_stamp.clear();
    for field in &mut model.definition.fields {
        field.stamp.clear();
    }
    model
}

pub(crate) async fn preview(
    AdminAccess(browser): AdminAccess,
    user: BuildUser,
    State(state): State<AppState>,
    JsonBody(draft): JsonBody<ModelDraft>,
) -> Result<Response, AppError> {
    let slot = checked_slot(&state, &browser).await?;
    let candidate = Candidate::load(&state, &browser, &draft).await?;
    let output = sample::run(
        &state,
        &browser,
        &candidate.source,
        &candidate.definition.fields,
    )
    .await?;
    if resolve(&state, &browser, &draft).await? != candidate.source {
        return Err(AppError::Conflict);
    }
    let (id, affected) = candidate.issue(&state, &browser, &user, &draft).await?;
    let response = sample::response(&id, &affected, output)?;
    browser.deliver(&state.pool, hold(response, slot)).await
}

pub(crate) async fn apply(
    AdminAccess(browser): AdminAccess,
    user: BuildUser,
    State(state): State<AppState>,
    JsonBody(input): JsonBody<Apply<ModelDraft>>,
) -> Result<Response, AppError> {
    let draft = &input.draft;
    let candidate = Candidate::load(&state, &browser, draft).await?;
    let saved = candidate
        .publish(&state, &browser, &user, draft, &input.review_id)
        .await?;
    let current = browser.after_write(&state.pool).await?;
    if catalog::model(&state.pool, saved.id).await? != saved {
        return Err(AppError::Conflict);
    }
    let model = readable(&state, &current, draft.folder_id, saved).await?;
    current
        .deliver(&state.pool, Json(public_model(model)).into_response())
        .await
}

pub(crate) async fn stop(
    AdminAccess(browser): AdminAccess,
    user: BuildUser,
    State(state): State<AppState>,
    JsonBody(input): JsonBody<Stop>,
) -> Result<Response, AppError> {
    require(input.id > 0 && input.revision > 0)?;
    // Withdrawing approval must also work when the project cannot be queried.
    let mut tx = review::begin(&state, &browser, user.revision()).await?;
    let stopped = catalog::stop_model_in(&mut tx, input.id, input.revision).await?;
    tx.commit().await.map_err(StoreError::from)?;
    state.cache.forget_project(stopped.project_id);
    browser
        .after_write(&state.pool)
        .await?
        .deliver(&state.pool, StatusCode::NO_CONTENT.into_response())
        .await
}

async fn resolve(
    state: &AppState,
    browser: &BrowserAccess,
    draft: &ModelDraft,
) -> Result<Source, AppError> {
    source::for_author(
        state,
        browser,
        draft.question_id,
        draft.project_id,
        draft.folder_id,
    )
    .await
}

struct Candidate {
    source: Source,
    previous: Option<Model>,
    definition: ModelDefinition,
}

#[derive(Serialize)]
struct Evidence<'a> {
    source: [u8; 32],
    previous: &'a Option<Model>,
    proposed: &'a ModelDefinition,
    impact: Impact,
}

impl Candidate {
    async fn load(
        state: &AppState,
        browser: &BrowserAccess,
        draft: &ModelDraft,
    ) -> Result<Self, AppError> {
        require(draft.question_id > 0 && draft.project_id > 0 && draft.folder_id > 0)?;
        require((0..i64::MAX).contains(&draft.revision))?;
        let source = resolve(state, browser, draft).await?;
        let previous = catalog::model_for_question(&state.pool, draft.question_id).await?;
        let definition =
            definition::build(draft, previous.as_ref(), &source.row_stamp, &source.columns)?;
        Ok(Self {
            source,
            previous,
            definition,
        })
    }

    async fn issue(
        &self,
        state: &AppState,
        browser: &BrowserAccess,
        user: &BuildUser,
        draft: &ModelDraft,
    ) -> Result<(String, Vec<String>), AppError> {
        let (mut tx, evidence) = self.checked(state, browser, user, draft).await?;
        let id = review::issue(&mut tx, browser, review::Draft::Model(draft), &evidence).await?;
        tx.commit().await.map_err(StoreError::from)?;
        Ok((id, evidence.impact.affected))
    }

    async fn publish(
        &self,
        state: &AppState,
        browser: &BrowserAccess,
        user: &BuildUser,
        draft: &ModelDraft,
        id: &str,
    ) -> Result<Model, AppError> {
        let (mut tx, evidence) = self.checked(state, browser, user, draft).await?;
        review::consume(&mut tx, browser, id, review::Draft::Model(draft), &evidence).await?;
        evidence.impact.withdraw_metrics(&mut tx).await?;
        let saved = catalog::save_model_in(
            &mut tx,
            draft.question_id,
            draft.project_id,
            draft.revision,
            &self.definition,
        )
        .await?;
        tx.commit().await.map_err(StoreError::from)?;
        state.cache.forget_project(saved.project_id);
        Ok(saved)
    }

    async fn checked(
        &self,
        state: &AppState,
        browser: &BrowserAccess,
        user: &BuildUser,
        draft: &ModelDraft,
    ) -> Result<(Transaction<'static, Sqlite>, Evidence<'_>), AppError> {
        // The protected-content index shares the revision guarded by begin.
        let access = ContentAccess::load(&state.pool, user.user.role, user.perms()).await?;
        let mut tx = review::begin(state, browser, user.revision()).await?;
        let question = questions::get(&mut *tx, draft.question_id).await?;
        user.require_folder(question.folder_id)?;
        user.require_folder(draft.folder_id)?;
        if !user.uses(draft.project_id) || !access.question(question.id) {
            return Err(StoreError::NotFound.into());
        }
        let locks = locks::of_question(&mut *tx, question.id).await?;
        require_unlocked(question_lock(user.user.role, &locks).is_some())?;
        let source = cache::definition(
            &self.source.project,
            (
                question.folder_id,
                &question.title,
                question.chart_type,
                &question.visual_config,
                &question.filters,
                self.source.project.max_connections,
                self.source.project.query_timeout_ms,
                &self.source.def,
                &self.source.columns,
            ),
        )?;
        if projects::get(&mut *tx, draft.project_id).await? != self.source.project
            || model_source::definition(question, &self.source.project).as_ref()
                != Some(&self.source.def)
            || catalog::model_for_question(&mut *tx, draft.question_id).await? != self.previous
        {
            return Err(AppError::Conflict);
        }
        let impact = match &self.previous {
            Some(old) => Impact::load(&mut tx, user, &access, old, &self.definition).await?,
            None => Impact::default(),
        };
        let evidence = Evidence {
            source,
            previous: &self.previous,
            proposed: &self.definition,
            impact,
        };
        Ok((tx, evidence))
    }
}
