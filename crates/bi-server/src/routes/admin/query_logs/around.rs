//! `GET /admin/query-logs/:id/around`: one run and the strip of its group
//! around it, for the run's detail.

use axum::Json;
use axum::extract::State;
use bi_store::repos::query_logs::{self, Around};
use serde::Serialize;

use super::body::{RunBody, TickBody, tick};
use crate::auth::AdminUser;
use crate::error::AppError;
use crate::routes::input::PathParams;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct AroundBody {
    /// The group the run belongs to.
    key: String,
    run: RunBody,
    strip: Vec<TickBody>,
}

impl From<Around> for AroundBody {
    fn from(around: Around) -> Self {
        Self {
            key: around.key.to_string(),
            run: around.run.into(),
            strip: around.strip.into_iter().map(tick).collect(),
        }
    }
}

pub async fn around(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Json<AroundBody>, AppError> {
    let around = query_logs::around(&state.pool, id).await?;
    Ok(Json(around.into()))
}
