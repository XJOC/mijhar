//! One check of one alert: read the number, decide, send, and write down
//! what happened. The scheduler calls it for each due alert and the admin's
//! "check now" calls it by hand; both hold the mail turn while it runs.

use bi_store::repos::alerts::{self, Alert, CheckRecord, NewEvent};
use bi_store::repos::users;
use sqlx::types::chrono::NaiveDateTime;
use tokio::sync::OwnedSemaphorePermit;

use super::email::{self, Previous};
use super::machine::{self, Decision, Found};
use super::measure::{self, Channel, Measured};
use super::notify::{self, About, Scope};
use super::value::Reading;
use super::{Failure, Rule};
use crate::dates;
use crate::error::AppError;
use crate::mail::config::MailConfig;
use crate::mail::{self, Content, MailError};
use crate::routes::access::project_name;
use crate::routes::card::Card;
use crate::routes::widgets::Target;
use crate::state::AppState;

/// How long a failed check waits before it is tried again, and how many
/// times.
const RETRY_AFTER_SECONDS: i64 = 600;
const MAX_RETRIES: i64 = 2;

/// Why the check runs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Trigger {
    /// Its time came.
    Scheduled,
    /// The time set after a failure came.
    Retry,
    /// An admin asked: no retry, and no reminder.
    Manual,
}

/// What a message did, for its event.
#[derive(Debug)]
struct Sent {
    members: usize,
    delivered: usize,
    rejected: Vec<i64>,
}

#[derive(Debug)]
struct Evaluated {
    measured: Measured,
    decision: Decision,
    sent: Option<Sent>,
}

/// Runs the check and writes its result. The turn is only held, as proof
/// that no other mail job runs at the same time.
pub async fn check(
    state: &AppState,
    mail: &MailConfig,
    _turn: &OwnedSemaphorePermit,
    id: i64,
    trigger: Trigger,
    now: NaiveDateTime,
) -> Result<(), AppError> {
    let revision = measure::revision(state).await?;
    let alert = alerts::get(&state.pool, id).await?;
    if trigger != Trigger::Manual && alert.paused_at.is_some() {
        return Err(AppError::Forbidden);
    }
    let channel = Channel::open(state, alert.dashboard_id, Some(&alert), revision).await?;
    let evaluated = evaluate(state, mail, &alert, trigger, now, &channel).await;
    channel.recheck(state).await?;
    let record = record_of(&alert, trigger, now, evaluated);
    tracing::info!(
        alert_id = id,
        state = ?record.state,
        error_code = record.error_code,
        retry = record.retry.is_some(),
        events = record.events.len(),
        "alert checked"
    );
    alerts::record(&state.pool, id, &record).await?;
    Ok(())
}

async fn evaluate(
    state: &AppState,
    mail: &MailConfig,
    alert: &Alert,
    trigger: Trigger,
    now: NaiveDateTime,
    channel: &Channel<'_>,
) -> Result<Evaluated, Failure> {
    let card = Card::load(&state.pool, alert.widget_id).await?;
    let target = Target::of(state, &card).await?;
    let rule = Rule::of(alert);
    let measured = measure::measure(channel, state, &rule, &target, now).await?;
    let holds = measured.reading.holds(alert.op, alert.limit.as_deref());
    let decision = machine::decide(Found {
        state: alert.state,
        holds: Some(holds),
        repeat: alert.repeat,
        last_sent_at: alert.last_sent_at,
        now,
        manual: trigger == Trigger::Manual,
    });
    let sent = match decision.send {
        None => None,
        Some(_) => {
            let sent = send(
                state,
                mail,
                alert,
                (&card, &target),
                &measured,
                now,
                channel,
            )
            .await?;
            Some(sent)
        }
    };
    Ok(Evaluated {
        measured,
        decision,
        sent,
    })
}

async fn send(
    state: &AppState,
    config: &MailConfig,
    alert: &Alert,
    (card, target): (&Card, &Target),
    measured: &Measured,
    now: NaiveDateTime,
    channel: &Channel<'_>,
) -> Result<Sent, Failure> {
    let recipients = alerts::recipients(&state.pool, alert.id)
        .await
        .map_err(AppError::from)?;
    let audience = mail::audience::audience(state, std::slice::from_ref(card), &recipients).await?;
    let author = users::get(&state.pool, alert.created_by)
        .await
        .map_err(AppError::from)?;
    let about = About {
        name: &alert.name,
        op: alert.op,
        limit: alert.limit.as_deref(),
        repeat: alert.repeat,
        leave_url: notify::leave_url(state, alert.id),
        added_by: &author.name,
    };
    let previous = alert
        .last_value
        .clone()
        .zip(alert.last_checked_at)
        .map(|(value, at)| Previous { value, at });
    let rule = Rule::of(alert);
    let project_name = project_name(&state.pool, card.found.folder_id).await?;
    let scope = Scope {
        state,
        card,
        target,
        project_name: &project_name,
    };
    let message = notify::compose(&scope, &rule, &about, measured, previous, now);
    let rendered = email::render(&message);
    let content = Content {
        subject: rendered.subject.replace(['\r', '\n'], " "),
        text: rendered.text,
        html: rendered.html,
        unsubscribe_url: about.leave_url,
    };
    let delivery = tokio::time::timeout(std::time::Duration::from_secs(300), async {
        let mut delivery = mail::Delivery::default();
        for target in &audience.targets {
            let one = channel.deliver(state, config, target, &content).await?;
            delivery.sent += one.sent;
            delivery.rejected.extend(one.rejected);
        }
        Ok::<_, AppError>(delivery)
    })
    .await
    .map_err(|_| MailError::Unavailable)??;
    Ok(Sent {
        members: audience.members,
        delivered: delivery.sent,
        rejected: delivery.rejected,
    })
}

impl From<MailError> for Failure {
    fn from(err: MailError) -> Self {
        Self {
            code: err.code(),
            retryable: err.is_retryable(),
        }
    }
}

/// What to write for a check that ended as it did.
fn record_of(
    alert: &Alert,
    trigger: Trigger,
    now: NaiveDateTime,
    evaluated: Result<Evaluated, Failure>,
) -> CheckRecord {
    match evaluated {
        Ok(done) => succeeded(alert, now, trigger == Trigger::Manual, done),
        Err(failure) => failed(alert, trigger, now, failure),
    }
}

fn succeeded(alert: &Alert, now: NaiveDateTime, manual: bool, done: Evaluated) -> CheckRecord {
    let value = reading_text(&done.measured.reading);
    let sent_count = done.sent.as_ref().map_or(0, |sent| sent.delivered);
    let events = done
        .decision
        .events
        .iter()
        .map(|kind| {
            let carries_send = Some(*kind) == done.decision.send;
            let sent = done.sent.as_ref().filter(|_| carries_send);
            NewEvent {
                kind: *kind,
                value: Some(value.clone()),
                error_code: sent
                    .filter(|sent| !sent.rejected.is_empty())
                    .map(|_| "smtp_recipient_rejected"),
                manual,
                sent_count: sent.map_or(0, |sent| to_count(sent.delivered)),
                recipient_count: sent.map_or(0, |sent| to_count(sent.members)),
                rejected_user_ids: sent.map(|sent| sent.rejected.clone()).unwrap_or_default(),
            }
        })
        .collect();
    CheckRecord {
        state: done.decision.state,
        state_changed: done.decision.state != alert.state,
        checked_at: now,
        value: Some(value),
        error_code: None,
        sent_at: (sent_count > 0).then_some(now),
        retry: None,
        events,
    }
}

fn failed(alert: &Alert, trigger: Trigger, now: NaiveDateTime, failure: Failure) -> CheckRecord {
    // A regular check starts a new run of tries; only a retry carries on the
    // count of the one before.
    let tried = if trigger == Trigger::Retry {
        alert.retry_attempt
    } else {
        0
    };
    if failure.retryable && trigger != Trigger::Manual && tried < MAX_RETRIES {
        return CheckRecord {
            state: alert.state,
            state_changed: false,
            checked_at: now,
            value: None,
            error_code: Some(failure.code),
            sent_at: None,
            retry: Some((dates::plus_seconds(now, RETRY_AFTER_SECONDS), tried + 1)),
            events: Vec::new(),
        };
    }
    let decision = machine::decide(Found {
        state: alert.state,
        holds: None,
        repeat: alert.repeat,
        last_sent_at: alert.last_sent_at,
        now,
        manual: trigger == Trigger::Manual,
    });
    let events = decision
        .events
        .iter()
        .map(|kind| NewEvent {
            kind: *kind,
            value: None,
            error_code: Some(failure.code),
            manual: trigger == Trigger::Manual,
            sent_count: 0,
            recipient_count: 0,
            rejected_user_ids: Vec::new(),
        })
        .collect();
    CheckRecord {
        state: decision.state,
        state_changed: decision.state != alert.state,
        checked_at: now,
        value: None,
        error_code: Some(failure.code),
        sent_at: None,
        retry: None,
        events,
    }
}

fn reading_text(reading: &Reading) -> String {
    match reading {
        Reading::Number(text) => text.clone(),
        Reading::Rows(sample) => sample.count.to_string(),
    }
}

fn to_count(count: usize) -> i64 {
    i64::try_from(count).unwrap_or(i64::MAX)
}
