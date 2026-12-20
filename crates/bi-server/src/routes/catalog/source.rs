//! Live evidence for a catalog source. Only the publisher may bind an output
//! to a stable key. Consumers can use the surviving approvals and nothing else.

mod stamps;
#[cfg(test)]
mod tests;

use bi_engine::explorer::{self, Catalog};
use bi_engine::source::Sources;
use bi_store::StoreError;
use bi_store::builder::BuilderDef;
use bi_store::models::Project;
use bi_store::repos::catalog::{self, Model, ModelField};
use bi_store::repos::{projects, questions};
use serde::Serialize;

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query;
use crate::routes::questions::{model_source, model_source_for};
use crate::state::AppState;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub(crate) struct Output {
    pub(crate) name: String,
    pub(crate) data_type: String,
    pub(crate) stamp: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Source {
    pub(crate) project: Project,
    pub(crate) def: BuilderDef,
    pub(crate) row_stamp: String,
    pub(crate) columns: Vec<Output>,
}

impl Source {
    fn resolve(
        question_id: i64,
        project: Project,
        def: BuilderDef,
        catalog: &Catalog,
    ) -> Result<Self, AppError> {
        // The saved question was authorized before discovery. If its live
        // schema no longer supports it, the approval needs review.
        let fields = model_source::columns(&def, catalog).ok_or(AppError::Conflict)?;
        let (row_stamp, columns) = stamps::resolve(question_id, &project, &def, catalog, fields)?;
        Ok(Self {
            project,
            def,
            row_stamp,
            columns,
        })
    }

    fn check_rows(&self, model: &Model) -> Result<(), AppError> {
        if !model.active
            || model.project_id != self.project.id
            || model.definition.row_stamp != self.row_stamp
        {
            return Err(AppError::Conflict);
        }
        Ok(())
    }

    /// Losing a projection does not revoke independent fields. Even a count
    /// with no field must first establish that it still counts the same rows.
    pub(crate) fn available(&self, model: &Model) -> Result<Vec<ModelField>, AppError> {
        self.check_rows(model)?;
        Ok(model
            .definition
            .fields
            .iter()
            .filter(|field| {
                self.columns.iter().any(|output| {
                    output.name == field.column
                        && output.data_type == field.data_type
                        && output.stamp == field.stamp
                })
            })
            .cloned()
            .collect())
    }
}

pub(crate) async fn for_author(
    state: &AppState,
    browser: &BrowserAccess,
    question_id: i64,
    project_id: i64,
    folder_id: i64,
) -> Result<Source, AppError> {
    current(state, question_id, || {
        model_source_for(state, browser, question_id, project_id, folder_id)
    })
    .await
}

/// Only for a published metric on an already authorized board. The caller
/// checks the board's dependencies and session again at execution and delivery.
/// The viewer need not be able to open or edit the source question.
pub(crate) async fn published(state: &AppState, model: &Model) -> Result<Source, AppError> {
    let generation = query::cache::generation(&state.pool).await?;
    let source = current(state, model.question_id, || {
        stored(state, model, generation)
    })
    .await?;
    source.check_rows(model)?;
    Ok(source)
}

async fn stored(
    state: &AppState,
    model: &Model,
    generation: i64,
) -> Result<(Project, BuilderDef), AppError> {
    let mut tx = state.pool.begin().await.map_err(StoreError::from)?;
    if !model.active || catalog::model(&mut *tx, model.id).await? != *model {
        return Err(AppError::Conflict);
    }
    let question = questions::get(&mut *tx, model.question_id).await?;
    let project = projects::get(&mut *tx, model.project_id).await?;
    tx.commit().await.map_err(StoreError::from)?;
    let def = model_source::definition(question, &project).ok_or(StoreError::NotFound)?;
    if query::cache::generation(&state.pool).await? != generation {
        return Err(AppError::Conflict);
    }
    Ok((project, def))
}

async fn current<F>(
    state: &AppState,
    question_id: i64,
    read: impl Fn() -> F + Send + Sync,
) -> Result<Source, AppError>
where
    F: Future<Output = Result<(Project, BuilderDef), AppError>> + Send,
{
    let initial = read().await?;
    let source = query::runnable_source(state, &initial.0)?;
    let verify = || async {
        if read().await? != initial {
            return Err(AppError::Conflict);
        }
        Ok(())
    };
    // A one-read source avoids both the minute-old explorer catalog and a
    // pool still attached to a previous target under the same project id.
    let schema = explorer::schema_unless_down_checked(
        &Sources::new(),
        &state.limiter,
        &source,
        source.query_timeout,
        verify(),
    )
    .await;
    // Revocation must take precedence even if reading the schema failed.
    verify().await?;
    let schema = schema?.ok_or(StoreError::NotFound)?;
    Source::resolve(question_id, initial.0, initial.1, &schema)
}
