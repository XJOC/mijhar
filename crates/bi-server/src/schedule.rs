//! The one scheduler task: every minute it runs what is due. It lives on the
//! runtime the server already has, beside the cleanup task, and does nothing
//! at all while mail is off. Each kind of work takes at most ten due items
//! per minute, the one waiting longest first, so a burst spreads over the
//! next minutes instead of holding the mail turn for an hour.

use std::time::Duration;

use bi_store::repos::alerts::{self, Due};
use bi_store::repos::reports::{self as stored, RunTrigger};
use sqlx::types::chrono::NaiveDateTime;
use tokio::time::MissedTickBehavior;

use crate::alerts::{Trigger, check};
use crate::dates::{self, ReportTime};
use crate::mail::config::MailConfig;
use crate::reports;
use crate::state::AppState;

const INTERVAL: Duration = Duration::from_secs(60);
/// Items of each kind one minute handles.
const PER_TICK: i64 = 10;

/// Starts the task. It must be called from within the runtime.
pub fn spawn(state: AppState) {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(INTERVAL);
        ticker.set_missed_tick_behavior(MissedTickBehavior::Delay);
        loop {
            ticker.tick().await;
            tick(&state, dates::now()).await;
        }
    });
}

/// One minute's work, in the order the kinds go: each kind has one line.
pub(crate) async fn tick(state: &AppState, now: NaiveDateTime) {
    let Some(mail) = state.config.mail.as_ref() else {
        return;
    };
    run_reports(state, mail, now).await;
    run_alerts(state, mail, now).await;
}

/// Sends the reports that are due. A failure is logged and the next one goes
/// on, and the minute after it tries again.
async fn run_reports(state: &AppState, mail: &MailConfig, now: NaiveDateTime) {
    let due = match stored::due(&state.pool, now, PER_TICK).await {
        Ok(due) => due,
        Err(error) => {
            tracing::warn!(%error, "could not read the due reports");
            return;
        }
    };
    if due.is_empty() {
        return;
    }
    let turn = match state.mail_turn.take().await {
        Ok(turn) => turn,
        Err(error) => {
            tracing::warn!(%error, "mail turn unavailable");
            return;
        }
    };
    for item in due {
        claim_and_send(state, mail, &turn, item, now).await;
    }
}

/// The next send is written before this one starts, so a crash in the
/// middle never sends twice. A send found more than six hours late is
/// written down as missed and not made.
async fn claim_and_send(
    state: &AppState,
    mail: &MailConfig,
    turn: &tokio::sync::OwnedSemaphorePermit,
    item: stored::Due,
    now: NaiveDateTime,
) {
    let time = ReportTime {
        cadence: item.cadence,
        weekdays: item.weekdays,
        month_day: item.month_day,
        hour: item.hour,
    };
    let next = dates::next_run(time, now, state.config.utc_offset);
    match stored::claim(&state.pool, item.id, now, next).await {
        Ok(true) => {}
        Ok(false) => return,
        Err(error) => {
            tracing::warn!(report_id = item.id, %error, "could not claim the report");
            return;
        }
    }
    if item.due_at.is_some_and(|due| dates::is_missed(due, now)) {
        if let Err(error) = stored::record_missed(&state.pool, item.id, now).await {
            tracing::warn!(report_id = item.id, %error, "could not record the missed report");
        }
        return;
    }
    let trigger = if item.retry {
        RunTrigger::Retry
    } else {
        RunTrigger::Schedule
    };
    if let Err(error) = send_one(state, mail, turn, item.id, trigger, now).await {
        tracing::warn!(
            report_id = item.id,
            code = error.code(),
            "report send could not be saved"
        );
    }
}

async fn send_one(
    state: &AppState,
    mail: &MailConfig,
    turn: &tokio::sync::OwnedSemaphorePermit,
    id: i64,
    trigger: RunTrigger,
    now: NaiveDateTime,
) -> Result<(), crate::error::AppError> {
    let report = stored::get(&state.pool, id).await?;
    let run_id = reports::begin(state, &report, trigger, now).await?;
    reports::execute(state, mail, turn, &report, (run_id, trigger), now).await
}

/// Checks the alerts that are due. A failure is logged and the next one goes
/// on, and the minute after it tries again.
async fn run_alerts(state: &AppState, mail: &MailConfig, now: NaiveDateTime) {
    let due = match alerts::due(&state.pool, now, PER_TICK).await {
        Ok(due) => due,
        Err(error) => {
            tracing::warn!(%error, "could not read the due alerts");
            return;
        }
    };
    // Nothing due costs one read, and no wait for the mail turn.
    if due.is_empty() {
        return;
    }
    let turn = match state.mail_turn.take().await {
        Ok(turn) => turn,
        Err(error) => {
            tracing::warn!(%error, "mail turn unavailable");
            return;
        }
    };
    for item in due {
        claim_and_check(state, mail, &turn, item, now).await;
    }
}

/// The next check is written before this one starts, so a crash in the
/// middle never repeats it.
async fn claim_and_check(
    state: &AppState,
    mail: &MailConfig,
    turn: &tokio::sync::OwnedSemaphorePermit,
    item: Due,
    now: NaiveDateTime,
) {
    let next = dates::next_check(item.frequency, item.hour, now, state.config.utc_offset);
    match alerts::claim(&state.pool, item.id, now, next).await {
        Ok(true) => {}
        Ok(false) => return,
        Err(error) => {
            tracing::warn!(alert_id = item.id, %error, "could not claim the alert");
            return;
        }
    }
    let trigger = if item.retry {
        Trigger::Retry
    } else {
        Trigger::Scheduled
    };
    if let Err(error) = check(state, mail, turn, item.id, trigger, now).await {
        tracing::warn!(
            alert_id = item.id,
            code = error.code(),
            "alert check could not be saved"
        );
    }
}
