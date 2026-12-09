//! The alert's state machine, one function over what a check found. It
//! decides the new state, whether a message goes out, and which events are
//! written. It touches no clock, database or mail server.

use bi_store::repos::alerts::{EventKind, Repeat, State};
use sqlx::types::chrono::NaiveDateTime;

use crate::dates;

/// How long a reminder waits after the last message.
const REMINDER_AFTER_SECONDS: i64 = 24 * 3600;

/// What the check found, and the alert as it stood.
#[derive(Debug, Clone, Copy)]
pub struct Found {
    pub state: State,
    /// `None` when the check itself failed.
    pub holds: Option<bool>,
    pub repeat: Repeat,
    pub last_sent_at: Option<NaiveDateTime>,
    pub now: NaiveDateTime,
    /// A check an admin asked for sends only when the state turns `met`.
    pub manual: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Decision {
    pub state: State,
    /// The kind of message to send, if one goes out. It is also one of
    /// `events`, which gets the counts of the send.
    pub send: Option<EventKind>,
    pub events: Vec<EventKind>,
}

pub fn decide(found: Found) -> Decision {
    let Found {
        state,
        holds,
        repeat,
        last_sent_at,
        now,
        manual,
    } = found;
    let quiet = |state, events: Vec<EventKind>| Decision {
        state,
        send: None,
        events,
    };
    match (state, holds) {
        // One event for the whole run of failures, not one per check.
        (State::Failed, None) => quiet(State::Failed, Vec::new()),
        (_, None) => quiet(State::Failed, vec![EventKind::Failed]),
        (State::New | State::Ok, Some(true)) => Decision {
            state: State::Met,
            send: Some(EventKind::Fired),
            events: vec![EventKind::Fired],
        },
        // The check works again, and the condition holds: the recovery and
        // the message are both worth a line in the history.
        (State::Failed, Some(true)) => Decision {
            state: State::Met,
            send: Some(EventKind::Fired),
            events: vec![EventKind::Resumed, EventKind::Fired],
        },
        (State::Met, Some(true)) if reminder_due(repeat, last_sent_at, now, manual) => Decision {
            state: State::Met,
            send: Some(EventKind::Reminded),
            events: vec![EventKind::Reminded],
        },
        (State::Met, Some(true)) => quiet(State::Met, Vec::new()),
        (State::Met, Some(false)) => quiet(State::Ok, vec![EventKind::Recovered]),
        (State::Failed, Some(false)) => quiet(State::Ok, vec![EventKind::Resumed]),
        (State::New | State::Ok, Some(false)) => quiet(State::Ok, Vec::new()),
    }
}

fn reminder_due(
    repeat: Repeat,
    last_sent_at: Option<NaiveDateTime>,
    now: NaiveDateTime,
    manual: bool,
) -> bool {
    repeat == Repeat::Daily
        && !manual
        && last_sent_at
            .is_none_or(|sent| dates::seconds_between(sent, now) >= REMINDER_AFTER_SECONDS)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(text: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S").unwrap()
    }

    fn found(state: State, holds: Option<bool>) -> Found {
        Found {
            state,
            holds,
            repeat: Repeat::Once,
            last_sent_at: Some(at("2026-12-09 08:00:00")),
            now: at("2026-12-09 09:00:00"),
            manual: false,
        }
    }

    fn result(state: State, send: Option<EventKind>, events: &[EventKind]) -> Decision {
        Decision {
            state,
            send,
            events: events.to_vec(),
        }
    }

    use EventKind::{Failed, Fired, Recovered, Reminded, Resumed};

    #[test]
    fn new_or_ok_and_the_condition_holds_is_met_with_one_message() {
        for from in [State::New, State::Ok] {
            assert_eq!(
                decide(found(from, Some(true))),
                result(State::Met, Some(Fired), &[Fired])
            );
        }
    }

    #[test]
    fn met_and_the_condition_holds_says_nothing() {
        assert_eq!(
            decide(found(State::Met, Some(true))),
            result(State::Met, None, &[])
        );
    }

    #[test]
    fn a_daily_reminder_goes_once_24_hours_have_passed_since_the_last_message() {
        let remind = |last: Option<&str>, now: &str, manual: bool| {
            decide(Found {
                repeat: Repeat::Daily,
                last_sent_at: last.map(at),
                now: at(now),
                manual,
                ..found(State::Met, Some(true))
            })
        };
        let quiet = result(State::Met, None, &[]);
        let reminded = result(State::Met, Some(Reminded), &[Reminded]);
        assert_eq!(
            remind(Some("2026-12-08 09:00:00"), "2026-12-09 08:59:59", false),
            quiet
        );
        assert_eq!(
            remind(Some("2026-12-08 09:00:00"), "2026-12-09 09:00:00", false),
            reminded
        );
        assert_eq!(
            remind(Some("2026-12-01 09:00:00"), "2026-12-09 09:00:00", false),
            reminded
        );
        assert_eq!(remind(None, "2026-12-09 09:00:00", false), reminded);
        // A check asked for by hand never reminds, and "once" never does.
        assert_eq!(
            remind(Some("2026-12-01 09:00:00"), "2026-12-09 09:00:00", true),
            quiet
        );
        let once = decide(Found {
            repeat: Repeat::Once,
            last_sent_at: Some(at("2026-12-01 09:00:00")),
            now: at("2026-12-09 09:00:00"),
            ..found(State::Met, Some(true))
        });
        assert_eq!(once, quiet);
    }

    #[test]
    fn met_and_the_condition_no_longer_holds_recovers_without_a_message() {
        assert_eq!(
            decide(found(State::Met, Some(false))),
            result(State::Ok, None, &[Recovered])
        );
    }

    #[test]
    fn new_or_ok_and_the_condition_does_not_hold_changes_nothing_but_new_becomes_ok() {
        assert_eq!(
            decide(found(State::New, Some(false))),
            result(State::Ok, None, &[])
        );
        assert_eq!(
            decide(found(State::Ok, Some(false))),
            result(State::Ok, None, &[])
        );
    }

    #[test]
    fn failed_and_the_condition_does_not_hold_resumes_to_ok() {
        assert_eq!(
            decide(found(State::Failed, Some(false))),
            result(State::Ok, None, &[Resumed])
        );
    }

    #[test]
    fn failed_and_the_condition_holds_resumes_into_met_with_a_message() {
        assert_eq!(
            decide(found(State::Failed, Some(true))),
            result(State::Met, Some(Fired), &[Resumed, Fired])
        );
    }

    #[test]
    fn a_failed_check_is_one_event_per_run_of_failures_and_never_a_message() {
        for from in [State::New, State::Ok, State::Met] {
            assert_eq!(
                decide(found(from, None)),
                result(State::Failed, None, &[Failed]),
                "{from:?}"
            );
        }
        assert_eq!(
            decide(found(State::Failed, None)),
            result(State::Failed, None, &[])
        );
    }
}
