//! One send of one report: open the run, read the cards, write the message
//! once, send it to each recipient who may still see it, and write down how
//! it went. The scheduler calls it for each due report and the admin's "send
//! now" calls it by hand; both hold the mail turn while it runs.

use bi_store::json_fields::{FailedWidget, PublicFilters};
use bi_store::models::User;
use bi_store::repos::dashboards;
use bi_store::repos::reports::{self, Report, RunEnd, RunStatus, RunTrigger};
use bi_store::repos::users;
use sqlx::types::chrono::NaiveDateTime;
use tokio::sync::OwnedSemaphorePermit;

use super::compose::{self, About};
use super::gather::{Gathered, gather};
use super::load;
use crate::alerts::Failure;
use crate::dates::{self, ReportTime};
use crate::error::AppError;
use crate::mail::config::MailConfig;
use crate::mail::{self, Content};
use crate::state::AppState;

/// How long a failed send waits before it is tried again, and how many times.
const RETRY_AFTER_SECONDS: i64 = 600;
const MAX_RETRIES: i64 = 2;

/// What a send came to, before it is written as a run.
#[derive(Debug)]
struct Outcome {
    status: RunStatus,
    error_code: Option<&'static str>,
    failed: Vec<FailedWidget>,
    rejected: Vec<i64>,
    sent: usize,
    /// Recipients who did not stop the report.
    members: usize,
    retryable: bool,
}

impl Outcome {
    fn failed(code: &'static str, retryable: bool, members: usize) -> Self {
        Self {
            status: RunStatus::Failed,
            error_code: Some(code),
            failed: Vec::new(),
            rejected: Vec::new(),
            sent: 0,
            members,
            retryable,
        }
    }
}

impl From<Failure> for Outcome {
    fn from(failure: Failure) -> Self {
        Self::failed(failure.code, failure.retryable, 0)
    }
}

pub(crate) fn time_of(report: &Report) -> ReportTime {
    ReportTime {
        cadence: report.cadence,
        weekdays: report.weekdays,
        month_day: report.month_day,
        hour: report.hour,
    }
}

/// Opens the run as `sending`, with the dates the relative filters come to
/// at `now`, and returns its id.
pub(crate) async fn begin(
    state: &AppState,
    report: &Report,
    trigger: RunTrigger,
    now: NaiveDateTime,
) -> Result<i64, AppError> {
    let dashboard = dashboards::get(&state.pool, report.dashboard_id).await?;
    // A filter that cannot be resolved fails the send itself, with its code.
    let values =
        compose::resolve(state, &dashboard.filters, &report.filters, now).unwrap_or_default();
    let id =
        reports::start_run(&state.pool, report.id, trigger, now, &PublicFilters(values)).await?;
    Ok(id)
}

/// Runs the send and writes its result on the run `begin` opened. The turn
/// is only held, as proof that no other mail job runs at the same time.
pub(crate) async fn execute(
    state: &AppState,
    mail: &MailConfig,
    _turn: &OwnedSemaphorePermit,
    report: &Report,
    (run_id, trigger): (i64, RunTrigger),
    now: NaiveDateTime,
) -> Result<(), AppError> {
    let outcome = match attempt(state, mail, report, now).await {
        Ok(outcome) => outcome,
        Err(failure) => failure.into(),
    };
    let end = end_of(report, trigger, outcome, (now, dates::now()));
    tracing::info!(
        report_id = report.id,
        run_id,
        status = ?end.status,
        error_code = end.error_code,
        sent = end.sent_count,
        retry = end.retry.is_some(),
        "report sent"
    );
    reports::finish_run(&state.pool, run_id, &end, trigger != RunTrigger::Manual).await?;
    Ok(())
}

async fn attempt(
    state: &AppState,
    config: &MailConfig,
    report: &Report,
    now: NaiveDateTime,
) -> Result<Outcome, Failure> {
    let loaded = load::load(&state.pool, report.dashboard_id, &report.hidden_widgets).await?;
    let recipients = reports::recipients(&state.pool, report.id)
        .await
        .map_err(AppError::from)?;
    let audience = mail::audience::audience(state, &loaded.cards, &recipients).await?;
    if audience.targets.is_empty() {
        return Ok(nobody(audience.members));
    }
    let values = compose::resolve(state, &loaded.dashboard.filters, &report.filters, now)?;
    let gathered = gather(state, &loaded, &values).await;
    if gathered.queried == 0 || gathered.all_failed() {
        return Ok(all_failed(gathered, audience.members));
    }
    let author = users::get(&state.pool, report.created_by)
        .await
        .map_err(AppError::from)?;
    let leave_url = compose::page_url(state, &format!("schedules/{}/leave", report.id));
    let about = about(report, &author, leave_url.clone());
    let failed = gathered.failed.clone();
    let rendered = compose::compose(state, &loaded, gathered, &about, &values, now);
    let content = Content {
        subject: rendered.subject.replace(['\r', '\n'], " "),
        text: rendered.text,
        html: rendered.html,
        unsubscribe_url: leave_url,
    };
    let delivery = mail::deliver(config, &audience.targets, &content).await?;
    Ok(delivered(failed, delivery, audience.members))
}

pub(crate) fn about<'a>(report: &'a Report, author: &'a User, leave_url: String) -> About<'a> {
    About {
        name: &report.name,
        time: time_of(report),
        leave_url,
        added_by: &author.name,
    }
}

/// Everyone who still gets the report has lost the right to see it, or
/// everyone stopped it: nothing is read and nothing is sent.
fn nobody(members: usize) -> Outcome {
    if members > 0 {
        return Outcome::failed("recipient_forbidden", false, members);
    }
    Outcome {
        status: RunStatus::Sent,
        error_code: None,
        failed: Vec::new(),
        rejected: Vec::new(),
        sent: 0,
        members: 0,
        retryable: false,
    }
}

fn all_failed(gathered: Gathered, members: usize) -> Outcome {
    Outcome {
        failed: gathered.failed,
        ..Outcome::failed("report_all_cards_failed", gathered.retryable, members)
    }
}

fn delivered(failed: Vec<FailedWidget>, delivery: mail::Delivery, members: usize) -> Outcome {
    let refused = !delivery.rejected.is_empty();
    let status = match (delivery.sent, refused, failed.is_empty()) {
        (0, true, _) => RunStatus::Failed,
        (_, _, false) => RunStatus::Partial,
        _ => RunStatus::Sent,
    };
    Outcome {
        status,
        error_code: refused.then_some("smtp_recipient_rejected"),
        failed,
        rejected: delivery.rejected,
        sent: delivery.sent,
        members,
        retryable: false,
    }
}

/// What to write for a send that ended as it did. A regular send starts a
/// new run of tries; only a retry carries on the count of the one before.
fn end_of(
    report: &Report,
    trigger: RunTrigger,
    outcome: Outcome,
    (now, finished_at): (NaiveDateTime, NaiveDateTime),
) -> RunEnd {
    let tried = if trigger == RunTrigger::Retry {
        report.retry_attempt
    } else {
        0
    };
    let retry = (outcome.retryable && trigger != RunTrigger::Manual && tried < MAX_RETRIES)
        .then(|| (dates::plus_seconds(now, RETRY_AFTER_SECONDS), tried + 1));
    RunEnd {
        status: outcome.status,
        error_code: outcome.error_code,
        failed_widgets: outcome.failed,
        rejected_user_ids: outcome.rejected,
        sent_count: to_count(outcome.sent),
        recipient_count: to_count(outcome.members),
        finished_at,
        retry,
    }
}

fn to_count(count: usize) -> i64 {
    i64::try_from(count).unwrap_or(i64::MAX)
}
