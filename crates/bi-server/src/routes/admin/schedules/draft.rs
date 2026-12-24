//! `POST /admin/schedules/preview` and `/test`, and "how it arrived": a
//! report not saved yet, or one that was sent, drawn once. The preview
//! returns the message as it would be written; the test sends it to the admin
//! who asked and to nobody else.

use std::time::Duration;

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use bi_store::repos::{dashboards, reports as stored, widgets};
use serde::Serialize;

use super::body::ScheduleDraft;
use super::{require_mail, require_unprotected};
use crate::auth::AdminAccess;
use crate::dates;
use crate::error::AppError;
use crate::mail::frame::Rendered;
use crate::query::unattended::{require_independent, require_mail_card, require_shareable};
use crate::reports::{how_it_arrived, preview_draft, send_test};
use crate::routes::input::{JsonBody, PathParams};
use crate::state::AppState;

const TURN_WAIT: Duration = Duration::from_secs(10);

#[derive(Debug, Serialize)]
pub struct PreviewBody {
    subject: String,
    preheader: String,
    html: String,
}

impl From<Rendered> for PreviewBody {
    fn from(rendered: Rendered) -> Self {
        Self {
            subject: rendered.subject,
            preheader: rendered.preheader,
            html: rendered.html,
        }
    }
}

pub async fn preview(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    JsonBody(draft): JsonBody<ScheduleDraft>,
) -> Result<Response, AppError> {
    let now = dates::now();
    let checked = draft.check_rule(&state, now).await?;
    access.recheck(&state.pool).await?;
    let rendered = preview_draft(
        &state,
        &checked.input,
        &checked.loaded,
        &access.user.name,
        now,
    )
    .await?;
    access
        .deliver(
            &state.pool,
            Json(PreviewBody::from(rendered)).into_response(),
        )
        .await
}

pub async fn test(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    JsonBody(draft): JsonBody<ScheduleDraft>,
) -> Result<StatusCode, AppError> {
    let mail = require_mail(&state)?;
    let now = dates::now();
    let checked = draft.check_rule(&state, now).await?;
    let turn = state.mail_turn.take_within(TURN_WAIT).await?;
    access.recheck(&state.pool).await?;
    send_test(&state, mail, &checked.input, &checked.loaded, &access, now).await?;
    drop(turn);
    Ok(StatusCode::NO_CONTENT)
}

/// One run's message with its saved dates and today's numbers.
pub async fn run_html(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams((id, run_id)): PathParams<(i64, i64)>,
) -> Result<Response, AppError> {
    let report = stored::get(&state.pool, id).await?;
    require_unprotected(&state, report.dashboard_id).await?;
    let run = stored::run(&state.pool, id, run_id).await?;
    // A replay uses the dates saved on the run, bypassing resolve_saved.
    let dashboard = dashboards::get(&state.pool, report.dashboard_id).await?;
    require_independent(&dashboard.filters)?;
    require_shareable(&state.pool, dashboard.id).await?;
    for widget in widgets::list(&state.pool, dashboard.id).await? {
        if !report.hidden_widgets.contains(&widget.id) {
            require_mail_card(&widget)?;
        }
    }
    access.recheck(&state.pool).await?;
    let rendered = how_it_arrived(&state, &report, &run).await?;
    access
        .deliver(
            &state.pool,
            Json(PreviewBody::from(rendered)).into_response(),
        )
        .await
}
