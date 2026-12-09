//! What the alert routes send and take, and the rules a body must meet
//! before anything is stored or run.

use std::collections::HashSet;

use bi_store::StoreError;
use bi_store::decimal::Decimal;
use bi_store::json_fields::{AlertValue, PublicFilters};
use bi_store::models::ChartType;
use bi_store::repos::alerts::{
    Alert, AlertInput, Event, EventKind, Frequency, MAX_RECIPIENTS, Op, Recipient, Repeat, State,
};
use bi_store::repos::{permissions, users};
use serde::{Deserialize, Serialize};
use sqlx::types::chrono::NaiveDateTime;

use crate::dates;
use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
use crate::routes::card::Card;
use crate::routes::input::require;
use crate::state::AppState;

/// The body of `POST /admin/alerts`, `PUT /admin/alerts/:id` and the draft
/// routes: the alert without its id and its state.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AlertDraft {
    pub widget_id: i64,
    pub name: String,
    pub value: AlertValue,
    pub op: Op,
    #[serde(default)]
    pub limit: Option<String>,
    pub filters: FilterValues,
    pub frequency: Frequency,
    #[serde(default)]
    pub hour: Option<i64>,
    pub repeat: Repeat,
    /// Ids of users.
    pub recipients: Vec<i64>,
    #[serde(default)]
    pub paused: bool,
}

#[derive(Debug, Serialize)]
pub struct RecipientBody {
    user_id: i64,
    name: String,
    email: String,
    left: bool,
}

impl From<Recipient> for RecipientBody {
    fn from(recipient: Recipient) -> Self {
        Self {
            user_id: recipient.user_id,
            name: recipient.name,
            email: recipient.email,
            left: recipient.left_at.is_some(),
        }
    }
}

#[derive(Debug, Serialize)]
pub struct AlertBody {
    id: i64,
    widget_id: i64,
    name: String,
    value: AlertValue,
    op: Op,
    limit: Option<String>,
    filters: FilterValues,
    frequency: Frequency,
    hour: Option<i64>,
    repeat: Repeat,
    recipients: Vec<RecipientBody>,
    paused: bool,
    state: State,
    state_since: Option<String>,
    last_value: Option<String>,
    last_checked_at: Option<String>,
    last_error_code: Option<String>,
    next_check_at: Option<String>,
}

impl AlertBody {
    pub fn new(alert: Alert, recipients: Vec<Recipient>) -> Self {
        Self {
            id: alert.id,
            widget_id: alert.widget_id,
            name: alert.name,
            value: alert.value,
            op: alert.op,
            limit: alert.limit,
            filters: alert.filters.0,
            frequency: alert.frequency,
            hour: alert.hour,
            repeat: alert.repeat,
            recipients: recipients.into_iter().map(Into::into).collect(),
            paused: alert.paused_at.is_some(),
            state: alert.state,
            state_since: alert.state_since.map(timestamp),
            last_value: alert.last_value,
            last_checked_at: alert.last_checked_at.map(timestamp),
            last_error_code: alert.last_error_code,
            next_check_at: alert.next_check_at.map(timestamp),
        }
    }
}

#[derive(Debug, Serialize)]
pub struct EventBody {
    kind: EventKind,
    value: Option<String>,
    error_code: Option<String>,
    manual: bool,
    sent_count: i64,
    recipient_count: i64,
    rejected_user_ids: Vec<i64>,
    created_at: String,
}

impl From<Event> for EventBody {
    fn from(event: Event) -> Self {
        Self {
            kind: event.kind,
            value: event.value,
            error_code: event.error_code,
            manual: event.manual,
            sent_count: event.sent_count,
            recipient_count: event.recipient_count,
            rejected_user_ids: event.rejected_user_ids,
            created_at: timestamp(event.created_at),
        }
    }
}

/// `GET /admin/alerts/:id`: the alert and its last 20 events.
#[derive(Debug, Serialize)]
pub struct AlertDetail {
    #[serde(flatten)]
    pub alert: AlertBody,
    pub events: Vec<EventBody>,
}

pub fn timestamp(at: NaiveDateTime) -> String {
    at.format("%Y-%m-%d %H:%M:%S").to_string()
}

/// A draft that passed every rule, with the card it is about.
#[derive(Debug)]
pub struct Checked {
    pub input: AlertInput,
    pub card: Card,
}

impl AlertDraft {
    /// The rules of the contract that need no recipient: the card, the
    /// condition, the value, the schedule and the filters. A body that
    /// breaks one is `422 invalid_input`.
    pub async fn check_rule(
        self,
        state: &AppState,
        now: NaiveDateTime,
    ) -> Result<Checked, AppError> {
        let card = Card::load(&state.pool, self.widget_id).await?;
        let kind = card.found.widget.chart_type;
        require((1..=120).contains(&self.name.trim().chars().count()))?;
        require(!kind.is_text())?;
        require(value_fits(kind, self.op, &self.value))?;
        require(limit_fits(self.op, self.limit.as_deref()))?;
        require(schedule_fits(self.frequency, self.hour))?;
        let resolved = filters::resolve_relative(
            &card.dashboard.filters,
            &self.filters,
            now,
            state.config.utc_offset,
        )?;
        filters::variables(&card.dashboard.filters, &resolved)?;
        let hour = self.hour;
        let input = AlertInput {
            widget_id: self.widget_id,
            name: self.name.trim().to_owned(),
            value: self.value,
            op: self.op,
            limit: self.limit.map(|limit| limit.trim().to_owned()),
            filters: PublicFilters(self.filters),
            frequency: self.frequency,
            hour,
            repeat: self.repeat,
            paused: self.paused,
            next_check_at: dates::next_check(self.frequency, hour, now, state.config.utc_offset),
            recipients: self.recipients,
        };
        Ok(Checked { input, card })
    }
}

impl Checked {
    /// The recipients: one to 50, each a user who is active and may run the
    /// card, once. More than 50 is `409 conflict`, the store's limit.
    pub async fn check_recipients(&self, state: &AppState) -> Result<(), AppError> {
        let ids = &self.input.recipients;
        if ids.len() > MAX_RECIPIENTS {
            return Err(AppError::Conflict);
        }
        require(!ids.is_empty() && ids.iter().collect::<HashSet<_>>().len() == ids.len())?;
        for id in ids {
            let user = match users::get(&state.pool, *id).await {
                Ok(user) => user,
                Err(StoreError::NotFound) => return Err(AppError::InvalidInput),
                Err(err) => return Err(err.into()),
            };
            let perms = permissions::for_user(&state.pool, user.id).await?;
            if !user.is_active || !self.card.can_run(user.role, &perms) {
                return Err(AppError::RecipientForbidden);
            }
        }
        Ok(())
    }
}

/// A card that is a number has no value to choose; any other card names a
/// column and how its rows become one number. "Rows appear" is for tables.
fn value_fits(kind: ChartType, op: Op, value: &AlertValue) -> bool {
    let is_number_card = matches!(
        kind,
        ChartType::Kpi | ChartType::Progress | ChartType::Gauge
    );
    match (op, value) {
        (Op::Rows, AlertValue::Card(_)) => kind == ChartType::Table,
        (Op::Rows, AlertValue::Column(_)) => false,
        (_, AlertValue::Card(_)) => is_number_card,
        (_, AlertValue::Column(pick)) => !is_number_card && !pick.column.trim().is_empty(),
    }
}

fn limit_fits(op: Op, limit: Option<&str>) -> bool {
    match (op, limit) {
        (Op::Rows, None) => true,
        (Op::Rows, Some(_)) | (Op::Gt | Op::Lt, None) => false,
        (_, Some(limit)) => Decimal::parse(limit.trim()).is_some(),
    }
}

fn schedule_fits(frequency: Frequency, hour: Option<i64>) -> bool {
    match (frequency, hour) {
        (Frequency::Hourly, None) => true,
        (Frequency::Daily, Some(hour)) => (0..=23).contains(&hour),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_number_card_takes_no_column_and_other_cards_need_one() {
        let none = AlertValue::Card(Default::default());
        let column = |name: &str| {
            AlertValue::Column(bi_store::json_fields::ColumnPick {
                column: name.to_owned(),
                pick: bi_store::json_fields::Pick::Sum,
            })
        };
        for kind in [ChartType::Kpi, ChartType::Progress, ChartType::Gauge] {
            assert!(value_fits(kind, Op::Gt, &none));
            assert!(!value_fits(kind, Op::Gt, &column("a")));
            assert!(!value_fits(kind, Op::Rows, &none));
        }
        for kind in [
            ChartType::Bar,
            ChartType::Line,
            ChartType::Pie,
            ChartType::Table,
        ] {
            assert!(!value_fits(kind, Op::Lt, &none));
            assert!(value_fits(kind, Op::Lt, &column("a")));
            assert!(!value_fits(kind, Op::Lt, &column("  ")));
        }
        assert!(value_fits(ChartType::Table, Op::Rows, &none));
        assert!(!value_fits(ChartType::Bar, Op::Rows, &none));
        assert!(!value_fits(ChartType::Table, Op::Rows, &column("a")));
    }

    #[test]
    fn the_limit_is_a_decimal_for_above_and_below_and_absent_for_rows() {
        assert!(limit_fits(Op::Gt, Some("50")));
        assert!(limit_fits(Op::Lt, Some("-0.5")));
        assert!(!limit_fits(Op::Gt, Some("1e3")));
        assert!(!limit_fits(Op::Gt, Some("")));
        assert!(!limit_fits(Op::Gt, None));
        assert!(limit_fits(Op::Rows, None));
        assert!(!limit_fits(Op::Rows, Some("5")));
    }

    #[test]
    fn the_hour_goes_with_daily_only() {
        assert!(schedule_fits(Frequency::Hourly, None));
        assert!(!schedule_fits(Frequency::Hourly, Some(3)));
        assert!(schedule_fits(Frequency::Daily, Some(0)));
        assert!(schedule_fits(Frequency::Daily, Some(23)));
        assert!(!schedule_fits(Frequency::Daily, Some(24)));
        assert!(!schedule_fits(Frequency::Daily, Some(-1)));
        assert!(!schedule_fits(Frequency::Daily, None));
    }
}
