//! `POST /admin/alerts/preview` and `/test`: an alert not saved yet, run
//! once. The preview returns the message as it would be written; the test
//! sends it to the admin who asked and to nobody else.

use std::time::Duration;

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use serde::Serialize;

use super::body::AlertDraft;
use crate::alerts::{Preview, preview_draft, send_test};
use crate::auth::AdminUser;
use crate::dates;
use crate::error::AppError;
use crate::routes::input::JsonBody;
use crate::state::AppState;

const TURN_WAIT: Duration = Duration::from_secs(10);

#[derive(Debug, Serialize)]
pub struct PreviewBody {
    subject: String,
    preheader: String,
    html: String,
    /// The number now: the digits, or the count of rows.
    value: String,
}

impl From<Preview> for PreviewBody {
    fn from(preview: Preview) -> Self {
        Self {
            subject: preview.rendered.subject,
            preheader: preview.rendered.preheader,
            html: preview.rendered.html,
            value: preview.value,
        }
    }
}

pub async fn preview(
    AdminUser(admin): AdminUser,
    State(state): State<AppState>,
    JsonBody(draft): JsonBody<AlertDraft>,
) -> Result<Json<PreviewBody>, AppError> {
    let now = dates::now();
    let checked = draft.check_rule(&state, now).await?;
    let preview = preview_draft(&state, &checked.input, &checked.card, &admin.name, now).await?;
    Ok(Json(preview.into()))
}

pub async fn test(
    AdminUser(admin): AdminUser,
    State(state): State<AppState>,
    JsonBody(draft): JsonBody<AlertDraft>,
) -> Result<StatusCode, AppError> {
    let mail = state
        .config
        .mail
        .as_ref()
        .ok_or(AppError::MailNotConfigured)?;
    let now = dates::now();
    let checked = draft.check_rule(&state, now).await?;
    let turn = state.mail_turn.take_within(TURN_WAIT).await?;
    send_test(&state, mail, &checked.input, &checked.card, &admin, now).await?;
    drop(turn);
    Ok(StatusCode::NO_CONTENT)
}
