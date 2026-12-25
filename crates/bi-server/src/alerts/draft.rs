//! An alert not saved yet, run once: its message as it would be written, and
//! the same message sent to the one admin who asked. Both read the number
//! now, through the same path a scheduled check takes.

use bi_store::repos::alerts::AlertInput;
use sqlx::types::chrono::NaiveDateTime;

use super::Rule;
use super::email::{self, Rendered};
use super::measure::{self, Channel, Measured};
use super::notify::{self, About, Scope};
use super::value::Reading;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::mail::config::MailConfig;
use crate::mail::format::amount_unit;
use crate::mail::{self, Content};
use crate::routes::access::project_name;
use crate::routes::card::Card;
use crate::routes::widgets::Target;
use crate::state::AppState;

#[derive(Debug)]
pub struct Preview {
    pub rendered: Rendered,
    /// The number now, or how many rows there are.
    pub value: String,
}

/// A draft has no page where its recipients could stop it, so the link
/// goes to the list of alerts.
async fn compose(
    state: &AppState,
    input: &AlertInput,
    card: &Card,
    added_by: &str,
    now: NaiveDateTime,
) -> Result<(Rendered, Measured, Channel<'static>), AppError> {
    let revision = measure::revision(state).await?;
    let channel = Channel::open(state, card.dashboard.id, None, revision).await?;
    // The caller can have waited for the mail turn with an older card.
    let current = Card::load(&state.pool, input.widget_id).await?;
    if current.found != card.found
        || current.dashboard != card.dashboard
        || current.database != card.database
    {
        return Err(AppError::Forbidden);
    }
    let target = Target::of(state, card).await?;
    let rule = Rule {
        op: input.op,
        value: &input.value,
        filters: &input.filters,
    };
    let measured = measure::measure(&channel, state, &rule, &target, now).await?;
    let about = About {
        name: &input.name,
        op: input.op,
        limit: input.limit.as_deref(),
        repeat: input.repeat,
        leave_url: format!("{}admin/alerts", state.config.public_url),
        added_by,
    };
    let project_name = project_name(&state.pool, card.found.folder_id).await?;
    let amount_unit = amount_unit(&state.pool).await?;
    let scope = Scope {
        state,
        card,
        target: &target,
        project_name: &project_name,
        amount_unit: &amount_unit,
    };
    let message = notify::compose(&scope, &rule, &about, &measured, None, now);
    Ok((email::render(&message), measured, channel))
}

pub async fn preview_draft(
    state: &AppState,
    input: &AlertInput,
    card: &Card,
    added_by: &str,
    now: NaiveDateTime,
) -> Result<Preview, AppError> {
    let (rendered, measured, channel) = compose(state, input, card, added_by, now).await?;
    let value = match measured.reading {
        Reading::Number(text) => text,
        Reading::Rows(sample) => sample.count.to_string(),
    };
    channel.recheck_board(state).await?;
    Ok(Preview { rendered, value })
}

impl Channel<'_> {
    pub(super) async fn check_test_step(
        &self,
        state: &AppState,
        target: &mail::Target,
        access: &BrowserAccess,
    ) -> Result<(), AppError> {
        self.recheck_board(state).await?;
        target.check_admin(&state.pool).await?;
        access.recheck(&state.pool).await
    }
}

/// Sends the draft to the requesting admin alone, whoever the alert's recipients are.
pub async fn send_test(
    state: &AppState,
    config: &MailConfig,
    input: &AlertInput,
    card: &Card,
    access: &BrowserAccess,
    now: NaiveDateTime,
) -> Result<(), AppError> {
    let (rendered, _, channel) = compose(state, input, card, &access.user.name, now).await?;
    let content = Content {
        subject: rendered.subject.replace(['\r', '\n'], " "),
        text: rendered.text,
        html: rendered.html,
        unsubscribe_url: format!("{}admin/alerts", state.config.public_url),
    };
    let target = mail::Target::for_admin(access);
    let delivery = mail::deliver_checked(config, &target, &content, || {
        channel.check_test_step(state, &target, access)
    })
    .await?;
    if delivery.sent == 0 {
        return Err(AppError::SmtpRecipientRejected);
    }
    Ok(())
}
