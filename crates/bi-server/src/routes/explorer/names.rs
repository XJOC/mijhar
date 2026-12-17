//! Full access reads labels from SQLite alone. Selected access also requires
//! fresh proof that each physical name is still visible.

use axum::Json;
use axum::extract::State;
use axum::response::{IntoResponse, Response};
use bi_store::repos::schema_labels::{self, TableLabels};
use serde::Serialize;

use super::discovery::{retain_labels, selected_catalog};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::rbac::browse::{self, BrowseScope};
use crate::routes::input::PathParams;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct LabelsBody {
    tables: Vec<TableLabels>,
}

pub async fn labels(
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    let (project, scope) = browse::load(&state.pool, &access.user, id).await?;
    let catalog = match scope {
        BrowseScope::Full => None,
        BrowseScope::Selected(selection) => {
            Some(selected_catalog(&state, &access, &project, &selection).await?)
        }
    };
    access.recheck(&state.pool).await?;
    let mut tables = schema_labels::list(&state.pool, project.id).await?;
    if let Some(catalog) = catalog {
        retain_labels(&mut tables, &catalog);
    }
    access
        .deliver(&state.pool, Json(LabelsBody { tables }).into_response())
        .await
}
