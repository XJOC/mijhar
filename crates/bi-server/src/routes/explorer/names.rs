//! `GET /projects/:id/labels`: the names an admin gave the project's tables
//! and columns. The check is the schema's, but the answer comes from SQLite
//! alone: no project database is opened and no `query_logs` row is written.

use axum::Json;
use axum::extract::State;
use bi_store::repos::schema_labels::{self, TableLabels};
use serde::Serialize;

use super::browsable_project;
use crate::auth::CurrentUser;
use crate::error::AppError;
use crate::routes::input::PathParams;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct LabelsBody {
    tables: Vec<TableLabels>,
}

pub async fn labels(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Json<LabelsBody>, AppError> {
    let project = browsable_project(&state, &user, id).await?;
    // The schema refuses an inactive project the same way, and the names are
    // only of use next to it.
    if !project.is_active {
        return Err(AppError::ProjectInactive);
    }
    let tables = schema_labels::list(&state.pool, project.id).await?;
    Ok(Json(LabelsBody { tables }))
}
