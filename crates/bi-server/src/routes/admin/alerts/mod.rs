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
use bi_store::repos::alerts::{self, Alert};
use serde::Deserialize;

use self::body::{AlertBody, AlertDetail, AlertDraft};
pub use self::draft::{preview, test};
use crate::alerts::{Trigger, check};
use crate::auth::AdminUser;
use crate::dates;
use crate::error::AppError;
use crate::mail::config::MailConfig;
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
    State(state): State<AppState>,
    QueryParams(query): QueryParams<ListQuery>,
) -> Result<Json<Vec<AlertBody>>, AppError> {
    let found = alerts::list(&state.pool, query.widget_id).await?;
    let mut out = Vec::with_capacity(found.len());
    for alert in found {
        out.push(with_recipients(&state, alert).await?);
    }
    Ok(Json(out))
}

pub async fn get(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Json<AlertDetail>, AppError> {
    let alert = alerts::get(&state.pool, id).await?;
    let events = alerts::events(&state.pool, id, EVENTS_SHOWN).await?;
    Ok(Json(AlertDetail {
        alert: with_recipients(&state, alert).await?,
        events: events.into_iter().map(Into::into).collect(),
    }))
}

pub async fn create(
    AdminUser(admin): AdminUser,
    State(state): State<AppState>,
    JsonBody(draft): JsonBody<AlertDraft>,
) -> Result<(StatusCode, Json<AlertBody>), AppError> {
    require_mail(&state)?;
    let checked = draft.check_rule(&state, dates::now()).await?;
    checked.check_recipients(&state).await?;
    let alert = alerts::create(&state.pool, &checked.input, admin.id).await?;
    Ok((
        StatusCode::CREATED,
        Json(with_recipients(&state, alert).await?),
    ))
}

pub async fn update(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(draft): JsonBody<AlertDraft>,
) -> Result<Json<AlertBody>, AppError> {
    require_mail(&state)?;
    // A missing alert is a 404 before the body is judged.
    alerts::get(&state.pool, id).await?;
    let checked = draft.check_rule(&state, dates::now()).await?;
    checked.check_recipients(&state).await?;
    let alert = alerts::update(&state.pool, id, &checked.input).await?;
    Ok(Json(with_recipients(&state, alert).await?))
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
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Json<AlertBody>, AppError> {
    let mail = require_mail(&state)?;
    alerts::get(&state.pool, id).await?;
    let turn = state.mail_turn.take_within(TURN_WAIT).await?;
    check(&state, mail, &turn, id, Trigger::Manual, dates::now()).await?;
    drop(turn);
    let alert = alerts::get(&state.pool, id).await?;
    Ok(Json(with_recipients(&state, alert).await?))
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
