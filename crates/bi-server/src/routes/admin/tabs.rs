//! `/admin/dashboards/:id/tabs` and `/admin/tabs/:id`. The list is part of
//! `GET /dashboards/:id`. The tabs rule itself, and the transaction every
//! change runs in, belong to `bi_store::repos::tabs`; this file checks the
//! permission and the shape of the input, and answers.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::models::Tab;
use bi_store::repos::locks::DashboardLocks;
use bi_store::repos::tabs::{self, TabError};
use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::rbac::locks::{require_unlocked, tab_delete_locked};
use crate::routes::build::BuildUser;
use crate::routes::input::{JsonBody, PathParams, QueryParams, not_blank, require};
use crate::state::AppState;

/// The schema's `CHECK` on `dashboard_tabs.name` counts characters after
/// trimming spaces only, so this counts the same way.
const NAME_MAX_CHARS: usize = 60;

#[derive(Debug, Serialize)]
pub struct TabBody {
    id: i64,
    name: String,
    position: i64,
}

impl From<Tab> for TabBody {
    fn from(tab: Tab) -> Self {
        Self {
            id: tab.id,
            name: tab.name,
            position: tab.position,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewTab {
    name: String,
    /// Required on a dashboard without tabs and refused on one with tabs;
    /// the store knows which it is.
    #[serde(default)]
    first_name: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TabUpdate {
    name: String,
    position: usize,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TabDelete {
    #[serde(default)]
    move_to: Option<i64>,
}

/// A tab the rule refused is a bad value in the request; the rest are the
/// store's own errors (`not_found`, `conflict`).
pub(super) fn refused(err: TabError) -> AppError {
    match err {
        TabError::Refused(reason) => {
            tracing::debug!(reason, "tab request refused");
            AppError::InvalidInput
        }
        TabError::Store(err) => err.into(),
    }
}

pub(super) fn name_is_valid(name: &str) -> bool {
    not_blank(name) && name.trim_matches(' ').chars().count() <= NAME_MAX_CHARS
}

/// The dashboard of a tab the user may change, with what is set on it.
async fn editable_tab(
    builder: &BuildUser,
    state: &AppState,
    id: i64,
) -> Result<DashboardLocks, AppError> {
    let dashboard_id = tabs::dashboard_of(&state.pool, id).await?;
    builder.dashboard(&state.pool, dashboard_id).await?;
    builder.require_editable(&state.pool, dashboard_id).await
}

pub async fn create(
    builder: BuildUser,
    State(state): State<AppState>,
    PathParams(dashboard_id): PathParams<i64>,
    JsonBody(body): JsonBody<NewTab>,
) -> Result<(StatusCode, Json<TabBody>), AppError> {
    builder.dashboard(&state.pool, dashboard_id).await?;
    builder.require_editable(&state.pool, dashboard_id).await?;
    require(name_is_valid(&body.name) && body.first_name.as_deref().is_none_or(name_is_valid))?;
    let tab = tabs::add_at(
        &state.pool,
        dashboard_id,
        &body.name,
        body.first_name.as_deref(),
        builder.revision(),
    )
    .await
    .map_err(refused)?;
    Ok((StatusCode::CREATED, Json(tab.into())))
}

pub async fn update(
    builder: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<TabUpdate>,
) -> Result<Json<TabBody>, AppError> {
    editable_tab(&builder, &state, id).await?;
    require(name_is_valid(&body.name))?;
    let tab = tabs::update_at(
        &state.pool,
        id,
        &body.name,
        body.position,
        builder.revision(),
    )
    .await?;
    Ok(Json(tab.into()))
}

/// Without `move_to` the tab's widgets are deleted with it.
pub async fn delete(
    builder: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    QueryParams(query): QueryParams<TabDelete>,
) -> Result<StatusCode, AppError> {
    let set = editable_tab(&builder, &state, id).await?;
    if query.move_to.is_none() {
        require_unlocked(tab_delete_locked(builder.user.role, &set, id))?;
    }
    let dashboard_id = tabs::delete_at(&state.pool, id, query.move_to, builder.revision())
        .await
        .map_err(refused)?;
    state.cache.forget_dashboard(dashboard_id);
    Ok(StatusCode::NO_CONTENT)
}
