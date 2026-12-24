//! What the report routes send and take, and the rules a body must meet
//! before anything is stored or run.

use std::collections::HashSet;

use bi_store::json_fields::{FailedWidget, PublicFilters};
use bi_store::repos::alerts::Recipient;
use bi_store::repos::reports::{
    Cadence, Report, ReportInput, Run, RunStatus, RunTrigger, Weekdays,
};
use bi_store::repos::widgets;
use serde::{Deserialize, Serialize};
use sqlx::types::chrono::NaiveDateTime;

use crate::dates::timestamp;
use crate::dates::{self, ReportTime};
use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
use crate::query::unattended::{require_independent, require_mail_card, require_shareable};
use crate::reports::{self, Loaded};
use crate::routes::admin::recipients::{self, RecipientBody};
use crate::routes::input::require;
use crate::state::AppState;

/// The body of `POST /admin/schedules`, `PUT /admin/schedules/:id` and the
/// draft routes: the report without its id and its run times.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ScheduleDraft {
    pub dashboard_id: i64,
    pub name: String,
    pub cadence: Cadence,
    /// 0 (Sunday) to 6 (Saturday).
    pub weekdays: Vec<i64>,
    #[serde(default)]
    pub month_day: Option<i64>,
    pub hour: i64,
    pub filters: FilterValues,
    pub hidden_widgets: Vec<i64>,
    /// Ids of users.
    pub recipients: Vec<i64>,
    #[serde(default)]
    pub paused: bool,
}

/// The last run, as the list shows it.
#[derive(Debug, Serialize)]
pub struct LastRun {
    id: i64,
    status: RunStatus,
    trigger: RunTrigger,
    started_at: String,
    sent_count: i64,
    recipient_count: i64,
    error_code: Option<String>,
}

impl From<&Run> for LastRun {
    fn from(run: &Run) -> Self {
        Self {
            id: run.id,
            status: run.status,
            trigger: run.trigger,
            started_at: timestamp(run.started_at),
            sent_count: run.sent_count,
            recipient_count: run.recipient_count,
            error_code: run.error_code.clone(),
        }
    }
}

#[derive(Debug, Serialize)]
pub struct ReportBody {
    id: i64,
    dashboard_id: i64,
    name: String,
    cadence: Cadence,
    weekdays: Vec<i64>,
    month_day: Option<i64>,
    hour: i64,
    filters: FilterValues,
    hidden_widgets: Vec<i64>,
    recipients: Vec<RecipientBody>,
    paused: bool,
    next_run_at: Option<String>,
    last_run: Option<LastRun>,
}

impl ReportBody {
    pub fn new(report: Report, recipients: Vec<Recipient>, last: Option<&Run>) -> Self {
        Self {
            id: report.id,
            dashboard_id: report.dashboard_id,
            name: report.name,
            cadence: report.cadence,
            weekdays: report.weekdays.days(),
            month_day: report.month_day,
            hour: report.hour,
            filters: report.filters.0,
            hidden_widgets: report.hidden_widgets,
            recipients: recipients.into_iter().map(Into::into).collect(),
            paused: report.paused_at.is_some(),
            next_run_at: report.next_run_at.map(timestamp),
            last_run: last.map(Into::into),
        }
    }
}

#[derive(Debug, Serialize)]
pub struct RunBody {
    id: i64,
    trigger: RunTrigger,
    status: RunStatus,
    error_code: Option<String>,
    failed_widgets: Vec<FailedWidget>,
    rejected_user_ids: Vec<i64>,
    sent_count: i64,
    recipient_count: i64,
    resolved_filters: FilterValues,
    started_at: String,
    finished_at: Option<String>,
}

impl From<Run> for RunBody {
    fn from(run: Run) -> Self {
        Self {
            id: run.id,
            trigger: run.trigger,
            status: run.status,
            error_code: run.error_code,
            failed_widgets: run.failed_widgets,
            rejected_user_ids: run.rejected_user_ids,
            sent_count: run.sent_count,
            recipient_count: run.recipient_count,
            resolved_filters: run.resolved_filters.0,
            started_at: timestamp(run.started_at),
            finished_at: run.finished_at.map(timestamp),
        }
    }
}

/// `GET /admin/schedules/:id`: the report and its last 20 runs.
#[derive(Debug, Serialize)]
pub struct ScheduleDetail {
    #[serde(flatten)]
    pub report: ReportBody,
    pub runs: Vec<RunBody>,
}

/// A draft that passed every rule, with the cards it would send.
#[derive(Debug)]
pub struct Checked {
    pub input: ReportInput,
    pub loaded: Loaded,
}

impl ScheduleDraft {
    /// The rules of the contract that need no recipient: the dashboard, the
    /// cards that stay, the days and the hour, and the filters. A body that
    /// breaks one is `422 invalid_input`; a dashboard that is not there is
    /// `404`.
    pub async fn check_rule(
        self,
        state: &AppState,
        now: NaiveDateTime,
    ) -> Result<Checked, AppError> {
        let loaded = reports::load(&state.pool, self.dashboard_id, &self.hidden_widgets).await?;
        require_independent(&loaded.dashboard.filters)?;
        require_shareable(&state.pool, self.dashboard_id).await?;
        for card in &loaded.cards {
            require_mail_card(&card.found.widget)?;
        }
        require((1..=120).contains(&self.name.trim().chars().count()))?;
        require(!loaded.cards.is_empty())?;
        let every = widgets::list(&state.pool, self.dashboard_id).await?;
        let unique: HashSet<_> = self.hidden_widgets.iter().collect();
        require(unique.len() == self.hidden_widgets.len())?;
        require(unique.iter().all(|id| every.iter().any(|w| w.id == **id)))?;
        let weekdays = Weekdays::from_days(&self.weekdays).ok_or(AppError::InvalidInput)?;
        require(days_fit(self.cadence, weekdays, self.month_day))?;
        require((0..=23).contains(&self.hour))?;
        filters::check_saved(
            &loaded.dashboard.filters,
            &self.filters,
            self.paused,
            now,
            state.config.utc_offset,
        )?;
        let time = ReportTime {
            cadence: self.cadence,
            weekdays,
            month_day: self.month_day,
            hour: self.hour,
        };
        let input = ReportInput {
            dashboard_id: self.dashboard_id,
            name: self.name.trim().to_owned(),
            cadence: self.cadence,
            weekdays,
            month_day: self.month_day,
            hour: self.hour,
            filters: PublicFilters(self.filters),
            hidden_widgets: self.hidden_widgets,
            paused: self.paused,
            next_run_at: dates::next_run(time, now, state.config.utc_offset),
            recipients: self.recipients,
        };
        Ok(Checked { input, loaded })
    }
}

impl Checked {
    /// The recipients: each must be a user who may run every card the report
    /// keeps.
    pub async fn check_recipients(&self, state: &AppState) -> Result<(), AppError> {
        recipients::check(state, &self.input.recipients, &self.loaded.cards).await
    }
}

/// The days that go with each cadence: daily takes one or more weekdays,
/// weekly exactly one, monthly none and a day of the month, which is 1 to 28
/// or -1 for the last. No other cadence takes a day of the month.
fn days_fit(cadence: Cadence, weekdays: Weekdays, month_day: Option<i64>) -> bool {
    match cadence {
        Cadence::Daily => weekdays.count() >= 1 && month_day.is_none(),
        Cadence::Weekly => weekdays.count() == 1 && month_day.is_none(),
        Cadence::Monthly => weekdays.count() == 0 && matches!(month_day, Some(-1) | Some(1..=28)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn days(list: &[i64]) -> Weekdays {
        Weekdays::from_days(list).unwrap()
    }

    #[test]
    fn each_cadence_takes_its_own_days_and_no_others() {
        assert!(days_fit(Cadence::Daily, days(&[0, 3]), None));
        assert!(days_fit(Cadence::Daily, days(&[0, 1, 2, 3, 4, 5, 6]), None));
        assert!(!days_fit(Cadence::Daily, days(&[]), None));
        assert!(!days_fit(Cadence::Daily, days(&[1]), Some(3)));
        assert!(days_fit(Cadence::Weekly, days(&[6]), None));
        assert!(!days_fit(Cadence::Weekly, days(&[1, 2]), None));
        assert!(!days_fit(Cadence::Weekly, days(&[]), None));
        assert!(!days_fit(Cadence::Weekly, days(&[1]), Some(1)));
        for good in [Some(1), Some(28), Some(-1)] {
            assert!(days_fit(Cadence::Monthly, days(&[]), good));
        }
        for bad in [None, Some(0), Some(29), Some(-2)] {
            assert!(!days_fit(Cadence::Monthly, days(&[]), bad), "{bad:?}");
        }
        assert!(!days_fit(Cadence::Monthly, days(&[1]), Some(5)));
    }
}
