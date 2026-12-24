//! What the alert routes send and take, and the rules a body must meet
//! before anything is stored or run.

use bi_store::decimal::Decimal;
use bi_store::json_fields::{AlertValue, DashboardFilter, PublicFilters};
use bi_store::models::ChartType;
use bi_store::repos::alerts::{
    Alert, AlertInput, Event, EventKind, Frequency, Op, Recipient, Repeat, State,
};
use serde::{Deserialize, Serialize, Serializer};
use sqlx::types::chrono::NaiveDateTime;

use crate::dates::{self, timestamp};
use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
use crate::query::unattended::{require_independent, require_mail_card, require_shareable};
use crate::routes::admin::recipients::{self, RecipientBody};
use crate::routes::card::Card;
use crate::routes::input::{not_blank, require};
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
    // Read only, so that a list of alerts needs no dashboard: `AlertDraft`
    // does not take them.
    card_title: String,
    dashboard_id: i64,
    filter_labels: FilterLabels,
}

impl AlertBody {
    pub fn new(alert: Alert, recipients: Vec<Recipient>) -> Self {
        let filter_labels = FilterLabels::of(&alert.dashboard_filters, &alert.filters.0);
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
            card_title: alert.card_title,
            dashboard_id: alert.dashboard_id,
            filter_labels,
        }
    }
}

/// The label of each filter the alert sets, by filter name: an object whose
/// keys keep the dashboard's order, which is the order the email lists them in.
#[derive(Debug)]
struct FilterLabels(Vec<(String, String)>);

impl FilterLabels {
    /// A filter with only blank values is not set, and one the dashboard no
    /// longer defines has no label to give.
    fn of(defined: &[DashboardFilter], values: &FilterValues) -> Self {
        let set = defined.iter().filter(|filter| {
            values
                .get(&filter.name)
                .is_some_and(|held| held.iter().any(|value| not_blank(value)))
        });
        Self(
            set.map(|filter| (filter.name.clone(), filter.label.clone()))
                .collect(),
        )
    }
}

impl Serialize for FilterLabels {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_map(self.0.iter().map(|(name, label)| (name, label)))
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
        require_independent(&card.dashboard.filters)?;
        require_shareable(&state.pool, card.dashboard.id).await?;
        require_mail_card(&card.found.widget)?;
        let kind = card.found.widget.chart_type;
        require((1..=120).contains(&self.name.trim().chars().count()))?;
        require(!kind.is_text())?;
        require(value_fits(kind, self.op, &self.value))?;
        require(limit_fits(self.op, self.limit.as_deref()))?;
        require(schedule_fits(self.frequency, self.hour))?;
        filters::check_saved(
            &card.dashboard.filters,
            &self.filters,
            self.paused,
            now,
            state.config.utc_offset,
        )?;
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
        recipients::check(
            state,
            &self.input.recipients,
            std::slice::from_ref(&self.card),
        )
        .await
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
    fn the_labels_go_out_as_an_object_in_the_dashboards_order() {
        let filter = |name: &str| DashboardFilter {
            name: name.to_owned(),
            label: name.to_uppercase(),
            depends_on: None,
            ..crate::test_support::fixtures::text_filter(name)
        };
        let set = ["end", "start"].map(|name| (name.to_owned(), vec!["x".to_owned()]));
        let labels = FilterLabels::of(&[filter("start"), filter("end")], &set.into());
        assert_eq!(
            serde_json::to_string(&labels).unwrap(),
            r#"{"start":"START","end":"END"}"#
        );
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
