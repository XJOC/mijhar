//! `/admin/alerts`: making, listing, changing and checking alerts. Only the
//! admin makes them, and every recipient is a Mijhar user who may run the
//! card. Without mail configured nothing that sends can start.

mod body;
mod draft;
#[cfg(test)]
mod tests;

use std::time::Duration;

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use bi_store::StoreError;
use bi_store::repos::alerts::{self, Alert};
use serde::Deserialize;

use self::body::{AlertBody, AlertDetail, AlertDraft};
pub use self::draft::{preview, test};
use crate::alerts::{Trigger, check};
use crate::auth::{AdminUser, BrowserAccess};
use crate::dates;
use crate::error::AppError;
use crate::mail::config::MailConfig;
use crate::rbac::content::unprotected_dashboard;
use crate::routes::input::{JsonBody, PathParams, QueryParams};
use crate::state::AppState;

/// Events the detail shows.
const EVENTS_SHOWN: i64 = 20;
/// How long a request waits behind another mail job.
const TURN_WAIT: Duration = Duration::from_secs(10);

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ListQuery {
    widget_id: Option<i64>,
}

pub async fn list(
    _admin: AdminUser,
    access: BrowserAccess,
    State(state): State<AppState>,
    QueryParams(query): QueryParams<ListQuery>,
) -> Result<Response, AppError> {
    let found = alerts::list(&state.pool, query.widget_id).await?;
    let protected = bi_store::repos::permissions::content::dependencies(&state.pool).await?;
    let mut out = Vec::with_capacity(found.len());
    for alert in found {
        if protected.dashboards.contains_key(&alert.dashboard_id) {
            continue;
        }
        out.push(with_recipients(&state, alert).await?);
    }
    access.deliver(&state.pool, Json(out).into_response()).await
}

pub async fn get(
    _admin: AdminUser,
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    let alert = available(&state, id).await?;
    let events = alerts::events(&state.pool, id, EVENTS_SHOWN).await?;
    let detail = AlertDetail {
        alert: with_recipients(&state, alert).await?,
        events: events.into_iter().map(Into::into).collect(),
    };
    access
        .deliver(&state.pool, Json(detail).into_response())
        .await
}

pub async fn create(
    AdminUser(admin): AdminUser,
    access: BrowserAccess,
    State(state): State<AppState>,
    JsonBody(draft): JsonBody<AlertDraft>,
) -> Result<Response, AppError> {
    require_mail(&state)?;
    let checked = draft::check_draft(&state, draft, dates::now()).await?;
    checked.check_recipients(&state).await?;
    require_unprotected(&state, checked.card.dashboard.id).await?;
    access.recheck(&state.pool).await?;
    let alert = alerts::create(&state.pool, &checked.input, admin.id).await?;
    reply(&state, access, alert, StatusCode::CREATED).await
}

pub async fn update(
    _admin: AdminUser,
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(draft): JsonBody<AlertDraft>,
) -> Result<Response, AppError> {
    require_mail(&state)?;
    // A missing alert is a 404 before the body is judged.
    available(&state, id).await?;
    let checked = draft::check_draft(&state, draft, dates::now()).await?;
    checked.check_recipients(&state).await?;
    require_unprotected(&state, checked.card.dashboard.id).await?;
    access.recheck(&state.pool).await?;
    let alert = alerts::update(&state.pool, id, &checked.input).await?;
    reply(&state, access, alert, StatusCode::OK).await
}

pub async fn delete(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    alerts::delete(&state.pool, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Checks now, without a retry; mail goes out when the state turns `met`.
/// A check that fails is written on the alert and still answers 200.
pub async fn check_now(
    _admin: AdminUser,
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    let mail = require_mail(&state)?;
    available(&state, id).await?;
    let turn = state.mail_turn.take_within(TURN_WAIT).await?;
    access.recheck(&state.pool).await?;
    available(&state, id).await?;
    check(&state, mail, &turn, id, Trigger::Manual, dates::now()).await?;
    drop(turn);
    let alert = alerts::get(&state.pool, id).await?;
    reply(&state, access, alert, StatusCode::OK).await
}

/// The mail settings, or `409 mail_not_configured`.
fn require_mail(state: &AppState) -> Result<&MailConfig, AppError> {
    state
        .config
        .mail
        .as_ref()
        .ok_or(AppError::MailNotConfigured)
}

async fn with_recipients(state: &AppState, alert: Alert) -> Result<AlertBody, AppError> {
    let recipients = alerts::recipients(&state.pool, alert.id).await?;
    Ok(AlertBody::new(alert, recipients))
}

async fn require_unprotected(state: &AppState, dashboard_id: i64) -> Result<(), AppError> {
    if !unprotected_dashboard(&state.pool, dashboard_id).await? {
        return Err(StoreError::NotFound.into());
    }
    Ok(())
}

async fn available(state: &AppState, id: i64) -> Result<Alert, AppError> {
    let alert = alerts::get(&state.pool, id).await?;
    require_unprotected(state, alert.dashboard_id).await?;
    Ok(alert)
}

async fn reply(
    state: &AppState,
    access: BrowserAccess,
    alert: Alert,
    status: StatusCode,
) -> Result<Response, AppError> {
    require_unprotected(state, alert.dashboard_id).await?;
    let body = with_recipients(state, alert).await?;
    access
        .deliver(&state.pool, (status, Json(body)).into_response())
        .await
}
