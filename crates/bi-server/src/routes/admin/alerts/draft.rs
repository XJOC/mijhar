//! `POST /admin/alerts/preview` and `/test`: an alert not saved yet, run
//! once. The preview returns the message as it would be written; the test
//! sends it to the admin who asked and to nobody else.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::Serialize;
use sqlx::types::chrono::NaiveDateTime;

use super::body::{AlertDraft, Checked};
use crate::alerts::{Preview, preview_draft, send_test};
use crate::auth::AdminAccess;
use crate::dates;
use crate::error::AppError;
use crate::routes::input::JsonBody;
use crate::state::AppState;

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
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    JsonBody(draft): JsonBody<AlertDraft>,
) -> Result<Response, AppError> {
    let now = dates::now();
    let checked = check_draft(&state, draft, now).await?;
    access.recheck(&state.pool).await?;
    let preview = preview_draft(
        &state,
        &checked.input,
        &checked.card,
        &access.user.name,
        now,
    )
    .await?;
    super::require_unprotected(&state, checked.card.dashboard.id).await?;
    access
        .deliver(
            &state.pool,
            Json(PreviewBody::from(preview)).into_response(),
        )
        .await
}

pub async fn test(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    JsonBody(draft): JsonBody<AlertDraft>,
) -> Result<StatusCode, AppError> {
    let mail = super::require_mail(&state)?;
    let now = dates::now();
    let checked = check_draft(&state, draft, now).await?;
    let turn = state.mail_turn.take_within(super::TURN_WAIT).await?;
    access.recheck(&state.pool).await?;
    super::require_unprotected(&state, checked.card.dashboard.id).await?;
    send_test(&state, mail, &checked.input, &checked.card, &access, now).await?;
    drop(turn);
    Ok(StatusCode::NO_CONTENT)
}

// Reject before validation can reveal the card type or dashboard filters.
pub(super) async fn check_draft(
    state: &AppState,
    draft: AlertDraft,
    now: NaiveDateTime,
) -> Result<Checked, AppError> {
    let dashboard_id = sqlx::query_scalar("SELECT dashboard_id FROM widgets WHERE id = ?")
        .bind(draft.widget_id)
        .fetch_one(&state.pool)
        .await
        .map_err(bi_store::StoreError::from)?;
    super::require_unprotected(state, dashboard_id).await?;
    draft.check_rule(state, now).await
}
