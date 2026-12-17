//! A report not saved yet, run once, and a report that was sent, drawn again:
//! the message as it would be written, the same message sent to the one admin
//! who asked, and "how it arrived". All read the cards now, through the same
//! path a scheduled send takes.

use bi_store::json_fields::PublicFilters;
use bi_store::repos::reports::{Report, ReportInput, Run};
use bi_store::repos::users;
use sqlx::types::chrono::NaiveDateTime;

use super::compose::{self, About};
use super::gather::gather;
use super::load::{self, Loaded};
use super::run::about;
use crate::auth::BrowserAccess;
use crate::dates::ReportTime;
use crate::error::AppError;
use crate::mail::config::MailConfig;
use crate::mail::frame::Rendered;
use crate::mail::{self, Content};
use crate::state::AppState;

async fn compose_draft(
    state: &AppState,
    input: &ReportInput,
    loaded: &Loaded,
    added_by: &str,
    now: NaiveDateTime,
) -> Result<Rendered, AppError> {
    loaded.recheck(&state.pool).await?;
    let values = compose::resolve(state, &loaded.dashboard.filters, &input.filters, now)?;
    let gathered = gather(state, loaded, &values).await;
    loaded.recheck(&state.pool).await?;
    let about = About {
        name: &input.name,
        time: ReportTime {
            cadence: input.cadence,
            weekdays: input.weekdays,
            month_day: input.month_day,
            hour: input.hour,
        },
        leave_url: compose::page_url(state, "admin/schedules"),
        added_by,
    };
    Ok(compose::compose(
        state, loaded, gathered, &about, &values, now,
    ))
}

/// The message of a draft with today's numbers. Nothing is sent.
pub async fn preview_draft(
    state: &AppState,
    input: &ReportInput,
    loaded: &Loaded,
    added_by: &str,
    now: NaiveDateTime,
) -> Result<Rendered, AppError> {
    compose_draft(state, input, loaded, added_by, now).await
}

impl mail::Target {
    pub(crate) fn for_admin(access: &BrowserAccess) -> Self {
        let admin = &access.user;
        Self {
            user_id: admin.id,
            name: admin.name.clone(),
            email: admin.email.clone(),
        }
    }

    // Drafts go only to the requesting admin and have no saved subscription.
    pub(crate) async fn check_admin(&self, pool: &sqlx::SqlitePool) -> Result<(), AppError> {
        let current = users::get(pool, self.user_id).await?;
        if !current.is_active || current.email != self.email {
            return Err(AppError::Forbidden);
        }
        crate::rbac::require_admin(current.role)
    }
}

impl Loaded {
    pub(super) async fn check_test_step(
        &self,
        state: &AppState,
        target: &mail::Target,
        access: &BrowserAccess,
    ) -> Result<(), AppError> {
        self.recheck(&state.pool).await?;
        target.check_admin(&state.pool).await?;
        access.recheck(&state.pool).await
    }
}

/// Sends the draft to the requesting admin alone, whoever the report's recipients are.
pub async fn send_test(
    state: &AppState,
    config: &MailConfig,
    input: &ReportInput,
    loaded: &Loaded,
    access: &BrowserAccess,
    now: NaiveDateTime,
) -> Result<(), AppError> {
    let rendered = compose_draft(state, input, loaded, &access.user.name, now).await?;
    let content = Content {
        subject: rendered.subject.replace(['\r', '\n'], " "),
        text: rendered.text,
        html: rendered.html,
        unsubscribe_url: compose::page_url(state, "admin/schedules"),
    };
    let target = mail::Target::for_admin(access);
    let delivery = mail::deliver_checked(config, &target, &content, || {
        loaded.check_test_step(state, &target, access)
    })
    .await?;
    if delivery.sent == 0 {
        return Err(AppError::SmtpRecipientRejected);
    }
    Ok(())
}

/// The message of one run as it was written then, with the dates its
/// filters came to and the numbers of today: no copy of what was sent is
/// kept.
pub async fn how_it_arrived(
    state: &AppState,
    report: &Report,
    run: &Run,
) -> Result<Rendered, AppError> {
    let loaded = load::load(&state.pool, report.dashboard_id, &report.hidden_widgets).await?;
    let PublicFilters(values) = run.resolved_filters.clone();
    let gathered = gather(state, &loaded, &values).await;
    let author = users::get(&state.pool, report.created_by).await?;
    let leave_url = compose::page_url(state, &format!("schedules/{}/leave", report.id));
    let about = about(report, &author, leave_url);
    loaded.recheck(&state.pool).await?;
    Ok(compose::compose(
        state,
        &loaded,
        gathered,
        &about,
        &values,
        run.started_at,
    ))
}
