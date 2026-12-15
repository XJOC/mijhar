//! A preview validates the complete draft without running its SQL. The same
//! checks run on import, including the user's current access to the destination.

#[cfg(test)]
mod tests;
mod validation;
pub(super) use validation::check_sql;

use std::collections::HashMap;

use axum::extract::{DefaultBodyLimit, State};
use axum::routing::post;
use axum::{Json, Router};
use bi_store::repos::dashboards::DashboardInput;
use bi_store::repos::draft_import::{self, DraftCard, Imported};
use bi_store::repos::folders;
use serde::Serialize;
use sha2::{Digest, Sha256};

use self::validation::Draft;
use crate::auth::hex;
use crate::error::AppError;
use crate::routes::build::BuildUser;
use crate::routes::input::{JsonBody, PathParams, require};
use crate::state::AppState;

pub(super) fn router() -> Router<AppState> {
    Router::new()
        .route("/drafts/preview", post(preview))
        .route("/drafts/import/{fingerprint}", post(import))
        .layer(DefaultBodyLimit::max(256 * 1024))
}

#[derive(Serialize)]
struct Preview {
    fingerprint: String,
    folder_name: String,
    project_name: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    sources: Vec<Source>,
}

#[derive(Serialize)]
struct Source {
    source: String,
    project_name: String,
}

struct Reviewed {
    preview: Preview,
    board: DashboardInput,
    cards: Vec<DraftCard>,
}

async fn review(user: &BuildUser, state: &AppState, draft: Draft) -> Result<Reviewed, AppError> {
    let (folder_id, bindings) = draft.destinations()?;
    user.require_folder(folder_id)?;
    let mut projects = HashMap::new();
    let mut sources = Vec::new();
    for binding in &bindings {
        let project = user.used_database(&state.pool, binding.project_id).await?;
        crate::routes::build::require_no_sql(!user.writes_sql(project.id))?;
        require(project.is_active && project.kind == binding.engine)?;
        if let Some(source) = binding.source {
            sources.push(Source {
                source: source.to_owned(),
                project_name: project.name.clone(),
            });
        }
        projects.insert(project.id, project);
    }
    let first = bindings.first().ok_or(AppError::InvalidInput)?;
    let project = projects
        .get(&first.project_id)
        .ok_or(AppError::InvalidInput)?;
    let folder = folders::get(&state.pool, folder_id).await?;
    // Keep the v1 bytes stable for retries across upgrades. V2 binds every
    // database name in first-use order, independent of hash map ordering.
    let input = if sources.is_empty() {
        serde_json::to_vec(&(user.user.id, &folder.name, &project.name, &draft))
    } else {
        serde_json::to_vec(&(user.user.id, &folder.name, &sources, &draft))
    }
    .map_err(|_| AppError::Internal("draft encoding"))?;
    let (board, cards) = draft.validate(&projects)?;
    Ok(Reviewed {
        preview: Preview {
            fingerprint: hex::encode(&Sha256::digest(&input)),
            folder_name: folder.name,
            project_name: project.name.clone(),
            sources,
        },
        board,
        cards,
    })
}

async fn preview(
    user: BuildUser,
    State(state): State<AppState>,
    JsonBody(draft): JsonBody<Draft>,
) -> Result<Json<Preview>, AppError> {
    Ok(Json(review(&user, &state, draft).await?.preview))
}

async fn import(
    user: BuildUser,
    State(state): State<AppState>,
    PathParams(fingerprint): PathParams<String>,
    JsonBody(draft): JsonBody<Draft>,
) -> Result<Json<Imported>, AppError> {
    let reviewed = review(&user, &state, draft).await?;
    require(reviewed.preview.fingerprint == fingerprint)?;
    let saved = draft_import::save(
        &state.pool,
        user.user.id,
        &fingerprint,
        &reviewed.board,
        &reviewed.cards,
    )
    .await?;
    Ok(Json(saved))
}
