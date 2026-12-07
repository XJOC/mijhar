//! The table explorer: `GET /projects/:id/schema`, and a table's rows and
//! CSV export. Every request checks, in order: the session (the extractor),
//! `can_browse_tables` through `rbac`, the project being active, then the
//! engine. Nothing here is cached; the engine keeps the catalog itself.

mod schema;

use axum::Json;
use axum::extract::State;
use axum::response::{IntoResponse, Response};
use bi_engine::explorer;
use bi_engine::source::ProjectSource;
use bi_store::StoreError;
use bi_store::models::User;
use bi_store::repos::{permissions, projects};

use crate::auth::CurrentUser;
use crate::error::AppError;
use crate::query;
use crate::rbac;
use crate::routes::input::PathParams;
use crate::state::AppState;

use self::schema::SchemaBody;

/// Not written to `query_logs`: it reads the catalog, not the user's data.
pub async fn schema(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    let source = browsable_source(&state, &user, id).await?;
    let catalog = explorer::schema(&state.sources, &state.limiter, &source).await?;
    Ok(Json(SchemaBody::from(&*catalog)).into_response())
}

/// The source of a project the user may browse. A project the user may not
/// browse is `403` whether or not it exists, so a viewer cannot tell which
/// ids are taken; only an admin sees `404`.
async fn browsable_source(
    state: &AppState,
    user: &User,
    project_id: i64,
) -> Result<ProjectSource, AppError> {
    let perms = permissions::for_user(&state.pool, user.id).await?;
    let project = match projects::get(&state.pool, project_id).await {
        Err(StoreError::NotFound) if !rbac::is_admin(user.role) => {
            return Err(AppError::Forbidden);
        }
        found => found?,
    };
    if !rbac::can_browse_project(user.role, &perms, &project) {
        return Err(AppError::Forbidden);
    }
    query::runnable_source(&project)
}

#[cfg(test)]
mod tests;
