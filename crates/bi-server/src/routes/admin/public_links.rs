//! `/admin/public-links` and `/admin/dashboards/:id/public-links`: making,
//! listing and cancelling the links that open a dashboard to anyone holding
//! the address. The token is in the answer that creates the link and nowhere
//! else: the database keeps its hash only.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::json_fields::PublicFilters;
use bi_store::repos::public_links::{self, PublicLinkListing};
use bi_store::repos::{dashboards, widgets};
use serde::{Deserialize, Serialize};

use crate::auth::{AdminUser, new_session_id, stored_id};
use crate::dates::timestamp;
use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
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

pub async fn list(
    _admin: AdminUser,
    State(state): State<AppState>,
    QueryParams(query): QueryParams<ListQuery>,
) -> Result<Json<Vec<PublicLinkBody>>, AppError> {
    let links = public_links::list(&state.pool, query.dashboard_id).await?;
    Ok(Json(links.into_iter().map(Into::into).collect()))
}

pub async fn create(
    AdminUser(admin): AdminUser,
    State(state): State<AppState>,
    PathParams(dashboard_id): PathParams<i64>,
    JsonBody(body): JsonBody<NewLink>,
) -> Result<(StatusCode, Json<CreatedLink>), AppError> {
    let dashboard = dashboards::get(&state.pool, dashboard_id).await?;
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

    let token = new_session_id()?;
    let saved = PublicFilters(body.filters);
    let link = public_links::create(
        &state.pool,
        dashboard_id,
        &stored_id(&token),
        &saved,
        admin.id,
    )
    .await?
    .ok_or(AppError::PublicLinkLimit)?;
    Ok((
        StatusCode::CREATED,
        Json(CreatedLink {
            link: link.into(),
            token,
        }),
    ))
}

pub async fn delete(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    public_links::delete(&state.pool, id).await?;
    Ok(StatusCode::NO_CONTENT)
}
