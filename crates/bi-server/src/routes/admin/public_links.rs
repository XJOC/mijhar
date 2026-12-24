//! `/admin/public-links` and `/admin/dashboards/:id/public-links`: making,
//! listing and cancelling the links that open a dashboard to anyone holding
//! the address. The token is in the answer that creates the link and nowhere
//! else: the database keeps its hash only.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use bi_store::StoreError;
use bi_store::json_fields::PublicFilters;
use bi_store::models::Dashboard;
use bi_store::repos::permissions::content::dependencies;
use bi_store::repos::public_links::{self, PublicLinkListing};
use bi_store::repos::{dashboards, widgets};
use serde::{Deserialize, Serialize};

use crate::auth::{AdminAccess, new_session_id, stored_id};
use crate::dates::timestamp;
use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
use crate::query::unattended::{require_independent, require_shareable};
use crate::rbac::content::unprotected_dashboard;
use crate::routes::input::{JsonBody, PathParams, QueryParams, require};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct PublicLinkBody {
    id: i64,
    dashboard_id: i64,
    dashboard_title: String,
    folder_name: String,
    project_name: String,
    filters: FilterValues,
    created_by_name: String,
    created_at: String,
    last_opened_at: Option<String>,
}

impl From<PublicLinkListing> for PublicLinkBody {
    fn from(link: PublicLinkListing) -> Self {
        Self {
            id: link.id,
            dashboard_id: link.dashboard_id,
            dashboard_title: link.dashboard_title,
            folder_name: link.folder_name,
            project_name: link.project_name,
            filters: link.filters.0,
            created_by_name: link.created_by_name,
            created_at: timestamp(link.created_at),
            last_opened_at: link.last_opened_at.map(timestamp),
        }
    }
}

/// The reply to creating a link: the link, and its token, which no other
/// reply ever holds.
#[derive(Serialize)]
pub struct CreatedLink {
    #[serde(flatten)]
    link: PublicLinkBody,
    token: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ListQuery {
    dashboard_id: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewLink {
    filters: FilterValues,
}

async fn require_unprotected(state: &AppState, dashboard_id: i64) -> Result<(), AppError> {
    if !unprotected_dashboard(&state.pool, dashboard_id).await? {
        return Err(StoreError::NotFound.into());
    }
    Ok(())
}

async fn linkable_dashboard(state: &AppState, id: i64) -> Result<Dashboard, AppError> {
    require_unprotected(state, id).await?;
    let dashboard = dashboards::get(&state.pool, id).await?;
    require_independent(&dashboard.filters)?;
    require_shareable(&state.pool, id).await?;
    Ok(dashboard)
}

pub async fn list(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    QueryParams(query): QueryParams<ListQuery>,
) -> Result<Response, AppError> {
    if let Some(id) = query.dashboard_id {
        require_unprotected(&state, id).await?;
    }
    let mut links = public_links::list(&state.pool, query.dashboard_id).await?;
    if let Some(id) = query.dashboard_id {
        require_unprotected(&state, id).await?;
    } else {
        // One dependency snapshot for the entire list, including unknown sources.
        let blocked = dependencies(&state.pool).await?.dashboards;
        links.retain(|link| !blocked.contains_key(&link.dashboard_id));
    }
    let body: Vec<PublicLinkBody> = links.into_iter().map(Into::into).collect();
    access
        .deliver(&state.pool, Json(body).into_response())
        .await
}

pub async fn create(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(dashboard_id): PathParams<i64>,
    JsonBody(body): JsonBody<NewLink>,
) -> Result<Response, AppError> {
    let dashboard = linkable_dashboard(&state, dashboard_id).await?;
    // A link to a board that cannot show a number is a mistake, not a link.
    let runs_a_query = widgets::list(&state.pool, dashboard_id)
        .await?
        .iter()
        .any(|widget| !widget.chart_type.is_text());
    require(runs_a_query)?;
    // The values a visitor will run with must be values a viewer could send.
    // A relative date is kept as written, so the link moves with the days.
    let resolved = filters::resolve_today(&state, &dashboard.filters, &body.filters)?;
    filters::variables(&dashboard.filters, &resolved)?;

    require_unprotected(&state, dashboard_id).await?;
    let token = new_session_id()?;
    let saved = PublicFilters(body.filters);
    let stamp = access.admin_stamp()?;
    let link = public_links::create_authorized(
        &state.pool,
        dashboard_id,
        &stored_id(&token),
        &saved,
        access.user.id,
        &stamp,
    )
    .await;
    if let Err(error) = linkable_dashboard(&state, dashboard_id).await {
        // A filter edit need not change the access revision while the insert waits.
        if let Ok(Some(created)) = link {
            let _ = public_links::delete_authorized(&state.pool, created.id, &stamp).await;
        }
        return Err(error);
    }
    let link = link?.ok_or(AppError::PublicLinkLimit)?;
    let response = (
        StatusCode::CREATED,
        Json(CreatedLink {
            link: link.into(),
            token,
        }),
    )
        .into_response();
    access.deliver(&state.pool, response).await
}

pub async fn delete(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    let stamp = access.admin_stamp()?;
    public_links::delete_authorized(&state.pool, id, &stamp).await?;
    access
        .deliver(&state.pool, StatusCode::NO_CONTENT.into_response())
        .await
}
