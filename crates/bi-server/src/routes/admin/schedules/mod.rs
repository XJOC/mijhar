//! `/admin/schedules`: making, listing, changing and sending scheduled
//! reports. Only the admin makes them, and every recipient is a Mijhar user
//! who may run every card the report keeps. Without mail configured nothing
//! that sends can start.

#[cfg(test)]
mod authorization_tests;
mod body;
mod draft;
#[cfg(test)]
mod field_tests;
#[cfg(test)]
mod rules_tests;
#[cfg(test)]
mod tests;

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use bi_store::repos::reports::{self as stored, Report, RunTrigger};
use serde::Serialize;

use self::body::{ReportBody, ScheduleDetail, ScheduleDraft};
pub use self::draft::{preview, run_html, test};
use crate::auth::{AdminAccess, BrowserAccess};
use crate::dates;
use crate::error::AppError;
use crate::mail::config::MailConfig;
use crate::reports;
use crate::routes::input::{JsonBody, PathParams};
use crate::state::AppState;

/// Runs the detail shows.
const RUNS_SHOWN: i64 = 20;
/// A run that has been `sending` this long never finished (the server went
/// down), and must not stop the next manual send.
const STUCK_AFTER_SECONDS: i64 = 3600;

pub async fn list(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
) -> Result<Response, AppError> {
    let mut found = stored::list(&state.pool).await?;
    let protected = bi_store::repos::permissions::content::dependencies(&state.pool).await?;
    found.retain(|report| !protected.dashboards.contains_key(&report.dashboard_id));
    let last = if found.is_empty() {
        Vec::new()
    } else {
        stored::last_runs(&state.pool).await?
    };
    let mut out = Vec::with_capacity(found.len());
    for report in found {
        let latest = last.iter().find(|run| run.schedule_id == report.id);
        let recipients = stored::recipients(&state.pool, report.id).await?;
        out.push(ReportBody::new(report, recipients, latest));
    }
    access.deliver(&state.pool, Json(out).into_response()).await
}

pub async fn get(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    let report = stored::get(&state.pool, id).await?;
    require_unprotected(&state, report.dashboard_id).await?;
    let runs = stored::runs(&state.pool, id, RUNS_SHOWN).await?;
    let recipients = stored::recipients(&state.pool, id).await?;
    let body = ReportBody::new(report, recipients, runs.first());
    let detail = ScheduleDetail {
        report: body,
        runs: runs.into_iter().map(Into::into).collect(),
    };
    access
        .deliver(&state.pool, Json(detail).into_response())
        .await
}

async fn require_unprotected(state: &AppState, dashboard_id: i64) -> Result<(), AppError> {
    if crate::rbac::content::unprotected_dashboard(&state.pool, dashboard_id).await? {
        Ok(())
    } else {
        Err(AppError::Forbidden)
    }
}

pub async fn create(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    JsonBody(draft): JsonBody<ScheduleDraft>,
) -> Result<Response, AppError> {
    require_mail(&state)?;
    let checked = draft.check_rule(&state, dates::now()).await?;
    checked.check_recipients(&state).await?;
    access.recheck(&state.pool).await?;
    let report = stored::create_authorized(
        &state.pool,
        &checked.input,
        access.user.id,
        &access.admin_stamp()?,
    )
    .await?;
    saved(&state, access, report, StatusCode::CREATED).await
}

pub async fn update(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(draft): JsonBody<ScheduleDraft>,
) -> Result<Response, AppError> {
    require_mail(&state)?;
    // A missing report is a 404 before the body is judged.
    let current = stored::get(&state.pool, id).await?;
    require_unprotected(&state, current.dashboard_id).await?;
    let checked = draft.check_rule(&state, dates::now()).await?;
    checked.check_recipients(&state).await?;
    access.recheck(&state.pool).await?;
    let report =
        stored::update_authorized(&state.pool, id, &checked.input, &access.admin_stamp()?).await?;
    saved(&state, access, report, StatusCode::OK).await
}

pub async fn delete(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    stored::delete_authorized(&state.pool, id, &access.admin_stamp()?).await?;
    access
        .deliver(&state.pool, StatusCode::NO_CONTENT.into_response())
        .await
}

#[derive(Debug, Serialize)]
pub struct Started {
    run_id: i64,
}

/// Starts a send now and answers at once. The send runs in the background
/// when the mail turn is free, and does not move the next scheduled time.
pub async fn send(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    require_mail(&state)?;
    let report = stored::get(&state.pool, id).await?;
    require_unprotected(&state, report.dashboard_id).await?;
    let now = dates::now();
    let since = dates::plus_seconds(now, -STUCK_AFTER_SECONDS);
    if stored::is_sending(&state.pool, id, since).await? {
        return Err(AppError::Conflict);
    }
    access.recheck(&state.pool).await?;
    let run_id = reports::begin(&state, &report, RunTrigger::Manual, now).await?;
    tokio::spawn(background(state.clone(), report, run_id, now));
    let response = (StatusCode::ACCEPTED, Json(Started { run_id })).into_response();
    access.deliver(&state.pool, response).await
}

async fn background(
    state: AppState,
    report: Report,
    run_id: i64,
    now: sqlx::types::chrono::NaiveDateTime,
) {
    let Some(mail) = state.config.mail.as_ref() else {
        return;
    };
    let turn = match state.mail_turn.take().await {
        Ok(turn) => turn,
        Err(error) => {
            tracing::warn!(%error, "mail turn unavailable");
            return;
        }
    };
    let job = (run_id, RunTrigger::Manual);
    if let Err(error) = reports::execute(&state, mail, &turn, &report, job, now).await {
        tracing::warn!(
            report_id = report.id,
            code = error.code(),
            "manual send could not be saved"
        );
    }
}

/// The mail settings, or `409 mail_not_configured`.
fn require_mail(state: &AppState) -> Result<&MailConfig, AppError> {
    state
        .config
        .mail
        .as_ref()
        .ok_or(AppError::MailNotConfigured)
}

async fn saved(
    state: &AppState,
    access: BrowserAccess,
    report: Report,
    status: StatusCode,
) -> Result<Response, AppError> {
    require_unprotected(state, report.dashboard_id).await?;
    let recipients = stored::recipients(&state.pool, report.id).await?;
    let last = stored::runs(&state.pool, report.id, 1).await?;
    let body = ReportBody::new(report, recipients, last.first());
    access
        .deliver(&state.pool, (status, Json(body)).into_response())
        .await
}
