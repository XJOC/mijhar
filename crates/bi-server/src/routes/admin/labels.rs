//! `PUT /admin/projects/:id/labels/:table`: replaces the names of one table
//! and its columns. The limits are the store's.

use axum::Json;
use axum::extract::State;
use bi_store::repos::projects;
use bi_store::repos::schema_labels::{self, ColumnLabel, LabelsError, TableLabels};
use serde::Deserialize;

use crate::auth::AdminUser;
use crate::error::AppError;
use crate::routes::input::{JsonBody, PathParams};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LabelsInput {
    /// Present, as a text or `null`: a body that leaves it out is refused,
    /// so a client cannot delete a table's names by forgetting a field.
    #[serde(deserialize_with = "Option::deserialize")]
    label: Option<String>,
    columns: Vec<ColumnInput>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ColumnInput {
    name: String,
    label: String,
}

pub async fn replace(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams((project_id, table)): PathParams<(i64, String)>,
    JsonBody(body): JsonBody<LabelsInput>,
) -> Result<Json<TableLabels>, AppError> {
    projects::get(&state.pool, project_id).await?;
    let columns: Vec<ColumnLabel> = body
        .columns
        .into_iter()
        .map(|column| ColumnLabel {
            name: column.name,
            label: column.label,
        })
        .collect();
    let saved = schema_labels::replace_table(
        &state.pool,
        project_id,
        &table,
        body.label.as_deref(),
        &columns,
    )
    .await
    .map_err(refused)?;
    Ok(Json(saved))
}

/// A limit the request breaks is a bad value in it; the rest are the
/// store's own errors (`not_found`).
fn refused(err: LabelsError) -> AppError {
    match err {
        LabelsError::Refused(reason) => {
            tracing::debug!(reason, "labels request refused");
            AppError::InvalidInput
        }
        LabelsError::Store(err) => err.into(),
    }
}
