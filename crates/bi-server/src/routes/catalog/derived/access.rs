use axum::body::Body;
use axum::response::Response;
use bi_store::StoreError;
use bi_store::repos::catalog::{self, Model, ModelQuestion};
use bi_store::repos::{edit_reviews, locks, permissions, projects, questions, sessions, trash};
use futures_util::TryStreamExt;
use sqlx::SqlitePool;

use super::super::source::{self, Source};
use super::NewDerived;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::rbac::locks::question_lock;
use crate::routes::build::BuildUser;
use crate::routes::questions::{model_source, model_source_for};
use crate::state::AppState;

pub(super) fn conceal(error: AppError) -> AppError {
    match error {
        AppError::Forbidden | AppError::Unauthenticated | AppError::EditLocked => {
            StoreError::NotFound.into()
        }
        other => other,
    }
}

pub(super) struct Approval {
    pub(super) model: Model,
    pub(super) source: Source,
    browser: BrowserAccess,
    folder_id: i64,
    write_revision: i64,
}

impl Approval {
    pub(super) async fn load(
        state: &AppState,
        browser: BrowserAccess,
        model_id: i64,
        folder_id: i64,
        expected: Option<i64>,
    ) -> Result<Self, AppError> {
        let write_revision = trash::access_revision(&state.pool).await?;
        let model = catalog::model(&state.pool, model_id).await?;
        let question = model.question_id;
        let project = model.project_id;
        if !model.active || expected.is_some_and(|revision| revision != model.revision) {
            // A conflict would disclose the existence of a hidden source.
            model_source_for(state, &browser, question, project, folder_id)
                .await
                .map_err(conceal)?;
            return Err(AppError::Conflict);
        }
        let source = source::for_author(state, &browser, question, project, folder_id)
            .await
            .map_err(conceal)?;
        let approved = Self {
            model,
            source,
            browser,
            folder_id,
            write_revision,
        };
        approved.check(&state.pool).await?;
        Ok(approved)
    }

    // A new edit lock may invalidate authoring without changing the browser's
    // read revision. Pin both until the result is ready.
    pub(super) async fn check(&self, pool: &SqlitePool) -> Result<(), AppError> {
        self.browser.recheck(pool).await.map_err(conceal)?;
        if trash::access_revision(pool).await? != self.write_revision {
            return Err(StoreError::NotFound.into());
        }
        Ok(())
    }

    pub(super) async fn insert(
        mut self,
        state: &AppState,
        draft: &NewDerived,
    ) -> Result<(Self, ModelQuestion), AppError> {
        let session_id = self.browser.review_owner().map_err(conceal)?;
        let mut tx = edit_reviews::begin(&state.pool).await?;
        let session = sessions::find_active(&mut *tx, &session_id)
            .await?
            .filter(|session| session.user == self.browser.user)
            .ok_or(StoreError::NotFound)?;
        let user = BuildUser::load(&mut tx, session.user)
            .await
            .map_err(conceal)?;
        let question = questions::get(&mut *tx, self.model.question_id).await?;
        user.require_folder(self.folder_id).map_err(conceal)?;
        user.require_folder(question.folder_id).map_err(conceal)?;
        let locks = locks::of_question(&mut *tx, question.id).await?;
        if !user.uses(self.model.project_id) || question_lock(user.user.role, &locks).is_some() {
            return Err(StoreError::NotFound.into());
        }
        // This also pins the placement checks and locks read by for_author.
        permissions::require_revision(&mut tx, self.write_revision).await?;
        let project = projects::get(&mut *tx, self.model.project_id).await?;
        if catalog::model(&mut *tx, self.model.id).await? != self.model
            || project != self.source.project
            || model_source::definition(question, &project).as_ref() != Some(&self.source.def)
        {
            return Err(AppError::Conflict);
        }
        let saved = catalog::create_derived_in(
            &mut tx,
            self.model.id,
            self.model.revision,
            self.folder_id,
            &draft.name,
            &draft.step,
        )
        .await?;
        // The insertion advances the revision. Pin its exact value before
        // releasing the writer so a later change cannot refresh this receipt.
        self.write_revision =
            sqlx::query_scalar("SELECT write_revision FROM field_state WHERE id = 1")
                .fetch_one(&mut *tx)
                .await
                .map_err(StoreError::from)?;
        tx.commit().await.map_err(StoreError::from)?;
        self.browser = self
            .browser
            .after_write(&state.pool)
            .await
            .map_err(conceal)?;
        let current = self.confirm(state, &saved).await?;
        Ok((current, saved))
    }

    pub(super) async fn confirm(
        self,
        state: &AppState,
        question: &ModelQuestion,
    ) -> Result<Self, AppError> {
        if catalog::derived(&state.pool, question.id).await? != *question {
            return Err(AppError::Conflict);
        }
        let current = Self::load(
            state,
            self.browser,
            question.model_id,
            question.folder_id,
            Some(self.model.revision),
        )
        .await?;
        if current.write_revision != self.write_revision {
            return Err(StoreError::NotFound.into());
        }
        if current.model != self.model
            || current.folder_id != self.folder_id
            || current.source != self.source
        {
            return Err(AppError::Conflict);
        }
        Ok(current)
    }

    pub(super) async fn deliver(
        self,
        pool: &SqlitePool,
        response: Response,
    ) -> Result<Response, AppError> {
        let revision = self.write_revision;
        if trash::access_revision(pool).await? != revision {
            return Err(StoreError::NotFound.into());
        }
        let db = pool.clone();
        let guarded = response.map(move |body| {
            Body::from_stream(body.into_data_stream().and_then(move |chunk| {
                let db = db.clone();
                async move {
                    if trash::access_revision(&db)
                        .await
                        .map_err(axum::Error::new)?
                        != revision
                    {
                        return Err(axum::Error::new(std::io::Error::other("access ended")));
                    }
                    Ok(chunk)
                }
            }))
        });
        self.browser.deliver(pool, guarded).await.map_err(conceal)
    }
}
