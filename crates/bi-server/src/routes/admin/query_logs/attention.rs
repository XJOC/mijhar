//! Whether a group of runs needs attention, and why. The rules live here and
//! nowhere else (`docs/design/querylog.md`, "Attention rules").

use bi_store::models::{QuerySource, QueryStatus};
use bi_store::repos::query_logs::{Group, GroupKey};
use serde::Serialize;
use sqlx::types::chrono::NaiveDateTime;

use crate::dates::seconds_between;

/// "Repeated" failures: this many in a row, or this many in the period.
const IN_A_ROW: i64 = 3;
const TIMEOUTS: i64 = 2;
const ERRORS: i64 = 3;
/// And at least one run in this many of the period's.
const ONE_IN: i64 = 10;
/// Errors older than this are history.
const RECENT: i64 = 24 * 3_600;

/// What is wrong with a group, in the order the rules are checked: the first
/// that holds names the group, and groups are listed worst first.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Attention {
    Failing,
    Timeout,
    Errors,
    Slow,
    Cut,
}

/// What the rules read of a group's figures.
#[derive(Debug, Clone, Copy)]
pub struct Facts {
    pub key: GroupKey,
    pub runs: i64,
    /// Failed runs that did not time out.
    pub errors: i64,
    pub timeouts: i64,
    /// Runs that gave a result, cut or whole, and their time together.
    pub ok_runs: i64,
    pub ok_ms: i64,
    /// Failed runs since the last success.
    pub streak: i64,
    pub last_failure_at: Option<NaiveDateTime>,
    /// The newest run's result was cut at a limit.
    pub last_cut: bool,
}

impl From<&Group> for Facts {
    fn from(group: &Group) -> Self {
        let figures = &group.figures;
        let newest = group.strip.last();
        Self {
            key: figures.key,
            runs: figures.runs,
            errors: figures.failed - figures.timeouts,
            timeouts: figures.timeouts,
            ok_runs: figures.runs - figures.failed,
            ok_ms: figures.ok_ms,
            streak: group.streak,
            last_failure_at: figures.last_failure_at,
            last_cut: newest.is_some_and(|tick| tick.status == QueryStatus::Truncated),
        }
    }
}

/// `None` when nothing needs a look. `timeout_ms` is the database's.
pub fn state(group: &Facts, timeout_ms: i64, now: NaiveDateTime) -> Option<Attention> {
    // Editor runs are drafts: failing is part of writing them.
    if group.key.source() == Some(QuerySource::Editor) {
        return None;
    }
    let share = |count: i64, least: i64| count >= least && count * ONE_IN >= group.runs;
    let recently = |at| seconds_between(at, now) <= RECENT;
    if group.streak >= IN_A_ROW {
        Some(Attention::Failing)
    } else if share(group.timeouts, TIMEOUTS) {
        Some(Attention::Timeout)
    } else if share(group.errors, ERRORS) && group.last_failure_at.is_some_and(recently) {
        Some(Attention::Errors)
    } else if group.ok_runs > 0 && group.ok_ms * 2 >= timeout_ms * group.ok_runs {
        // The average is at least half the timeout.
        Some(Attention::Slow)
    } else if group.last_cut && matches!(group.key, GroupKey::Card(_)) {
        // A table export or browse cut at the limit is expected.
        Some(Attention::Cut)
    } else {
        None
    }
}

#[cfg(test)]
mod tests;
