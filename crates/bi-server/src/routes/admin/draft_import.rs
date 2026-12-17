//! A preview validates the complete draft without running its SQL. The same
//! checks run on import, including the user's current access to the destination.

#[cfg(test)]
mod tests;
mod validation;
pub(super) use validation::check_sql;

use axum::response::Response;
use axum_extra::extract::cookie::CookieJar;
use bi_store::StoreError;
use bi_store::models::Project;
use bi_store::repos::{permissions::content, projects};
use std::collections::{BTreeSet, HashMap};

use axum::Router;
use axum::extract::{DefaultBodyLimit, State};
use axum::routing::post;
use bi_store::repos::dashboards::DashboardInput;
use bi_store::repos::draft_import::{self, DraftCard, Imported};

use serde::Serialize;
use sha2::{Digest, Sha256};

use self::validation::{Binding, Draft};
use super::edit_reviews::{Audience, Reviewer, revision};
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
    rights: Option<String>,
    context: String,
    folder_id: i64,
}

async fn load_sources(
    auth: &mut Reviewer,
    bindings: &[Binding<'_>],
) -> Result<(HashMap<i64, Project>, Vec<Source>), AppError> {
    let user = &auth.user;
    let mut projects = HashMap::new();
    let mut sources = Vec::new();
    for binding in bindings {
        if !user.uses(binding.project_id) {
            return Err(AppError::Forbidden);
        }
        let project = projects::get(&mut *auth.tx, binding.project_id).await?;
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
    Ok((projects, sources))
}

async fn review(auth: &mut Reviewer, draft: Draft) -> Result<Reviewed, AppError> {
    let (folder_id, bindings) = draft.destinations()?;
    auth.user.require_folder(folder_id)?;
    let (projects, sources) = load_sources(auth, &bindings).await?;
    let user = &auth.user;
    let first = bindings.first().ok_or(AppError::InvalidInput)?;
    let project = projects
        .get(&first.project_id)
        .ok_or(AppError::InvalidInput)?;
    let folder_name: String = sqlx::query_scalar("SELECT name FROM folders WHERE id=?")
        .bind(folder_id)
        .fetch_optional(&mut *auth.tx)
        .await
        .map_err(StoreError::from)?
        .ok_or(StoreError::NotFound)?;
    let protected: BTreeSet<_> = projects
        .keys()
        .copied()
        .filter(|id| user.perms().field_sources.contains_key(id))
        .collect();
    let mut audience = Audience::default();
    audience.add(folder_id, (!protected.is_empty()).then_some(&protected))?;
    let rights = audience.check(&mut auth.tx, user).await?;
    // Keep the v1 bytes stable for retries across upgrades. V2 binds every
    // database name in first-use order, independent of hash map ordering.
    let input = if sources.is_empty() {
        serde_json::to_vec(&(user.user.id, &folder_name, &project.name, &draft))
    } else {
        serde_json::to_vec(&(user.user.id, &folder_name, &sources, &draft))
    }
    .map_err(|_| AppError::Internal("draft encoding"))?;
    let (context, fingerprint) = fingerprints(input, rights.as_deref(), &mut auth.tx).await?;
    let (board, cards) = draft.validate(&projects)?;
    Ok(Reviewed {
        preview: Preview {
            fingerprint,
            folder_name,
            project_name: project.name.clone(),
            sources,
        },
        board,
        cards,
        rights,
        context,
        folder_id,
    })
}

async fn fingerprints(
    input: Vec<u8>,
    rights: Option<&str>,
    conn: &mut sqlx::SqliteConnection,
) -> Result<(String, String), AppError> {
    let mut hash = Sha256::new().chain_update(input);
    if let Some(rights) = rights {
        hash.update(rights);
    }
    let context = hex::encode(&hash.finalize());
    let fingerprint = if rights.is_some() {
        let mut hash = Sha256::new().chain_update(&context);
        hash.update(revision(conn).await?.to_be_bytes());
        hex::encode(&hash.finalize())
    } else {
        context.clone()
    };
    Ok((context, fingerprint))
}

async fn preview(
    user: BuildUser,
    State(state): State<AppState>,
    jar: CookieJar,
    JsonBody(draft): JsonBody<Draft>,
) -> Result<Response, AppError> {
    let mut auth = Reviewer::begin(&state, &jar, user).await?;
    let reviewed = review(&mut auth, draft).await?;
    auth.deliver(&state, reviewed.preview).await
}

async fn import(
    user: BuildUser,
    State(state): State<AppState>,
    jar: CookieJar,
    PathParams(fingerprint): PathParams<String>,
    JsonBody(draft): JsonBody<Draft>,
) -> Result<Response, AppError> {
    let mut auth = Reviewer::begin(&state, &jar, user).await?;
    let reviewed = review(&mut auth, draft).await?;
    let key = reviewed.receipt(&mut auth, &fingerprint).await?;
    let saved = draft_import::save_in(
        &mut auth.tx,
        auth.user.user.id,
        &key,
        &reviewed.board,
        &reviewed.cards,
    )
    .await?;
    if reviewed.rights.is_some() && key == fingerprint {
        // Inserts advance the revision. Only the exact reviewed request may
        // retry at the resulting revision, without predicting trigger counts.
        let post = revision(&mut auth.tx).await?;
        let receipt = reviewed.retry_key(&fingerprint, post);
        sqlx::query(
            "UPDATE draft_imports SET fingerprint=? WHERE dashboard_id=? AND fingerprint=?",
        )
        .bind(receipt)
        .bind(saved.dashboard_id)
        .bind(&key)
        .execute(&mut *auth.tx)
        .await
        .map_err(StoreError::from)?;
    }
    check_result(&mut auth, &saved, &reviewed).await?;
    auth.deliver(&state, saved).await
}

impl Reviewed {
    fn retry_key(&self, token: &str, revision: i64) -> String {
        let hash = Sha256::new()
            .chain_update(b"draft-retry/v1")
            .chain_update(token)
            .chain_update(&self.context)
            .chain_update(revision.to_be_bytes());
        hex::encode(&hash.finalize())
    }

    async fn receipt(&self, auth: &mut Reviewer, token: &str) -> Result<String, AppError> {
        if token == self.preview.fingerprint {
            return Ok(token.to_owned());
        }
        require(self.rights.is_some() && token.len() == 64)?;
        let key = self.retry_key(token, revision(&mut auth.tx).await?);
        // A stale preview must never reach the creation branch of save_in.
        let exists: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM draft_imports WHERE user_id=? AND fingerprint=?)",
        )
        .bind(auth.user.user.id)
        .bind(&key)
        .fetch_one(&mut *auth.tx)
        .await
        .map_err(StoreError::from)?;
        if !exists {
            return Err(AppError::Conflict);
        }
        Ok(key)
    }
}

async fn check_result(
    auth: &mut Reviewer,
    saved: &Imported,
    reviewed: &Reviewed,
) -> Result<(), AppError> {
    let folder = reviewed.folder_id;
    let deps = content::dependencies_in(&mut auth.tx).await?;
    let mut audience = Audience::default();
    audience.add(folder, deps.dashboards.get(&saved.dashboard_id))?;
    for id in &saved.question_ids {
        audience.add(folder, deps.questions.get(id))?;
    }
    // A receipt cannot attest to a newly protected dependency, even if the
    // author still has permission to use every source in the original draft.
    if audience.check(&mut auth.tx, &auth.user).await? != reviewed.rights {
        return Err(AppError::Conflict);
    }
    Ok(())
}
