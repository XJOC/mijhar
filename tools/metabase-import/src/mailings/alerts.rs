//! Metabase alerts as mijhar alerts: which widget each watches, its
//! condition, schedule and recipients.

use bi_store::decimal::Decimal;
use bi_store::json_fields::{AlertValue, ColumnPick, NoColumn, Pick, PublicFilters};
use bi_store::models::ChartType;
use bi_store::repos::alerts::{Frequency, MAX_ALERTS, Op, Repeat};
use bi_store::repos::widgets::WidgetInput;
use serde_json::Value;

use crate::export::Card;

use super::board::{Board, BoardWidget, Key};
use super::export::Alert;
use super::{Lost, Mailed, SkipReason, Skipped, Sources, recipients, timing};

#[derive(Debug)]
pub(crate) struct PlannedAlert {
    pub(crate) metabase_id: i64,
    pub(crate) name: String,
    pub(crate) dashboard: Key,
    /// The converted card, which finds the widget once it is written.
    pub(crate) card: WidgetInput,
    pub(crate) value: AlertValue,
    pub(crate) op: Op,
    pub(crate) limit: Option<String>,
    pub(crate) frequency: Frequency,
    pub(crate) hour: Option<i64>,
    pub(crate) repeat: Repeat,
    pub(crate) recipients: Vec<i64>,
    pub(crate) lost: Vec<Lost>,
}

type Condition = (Op, Option<String>, AlertValue);

/// The widget an alert's card became, with the dashboard that holds it.
struct Held<'a> {
    key: &'a Key,
    card: &'a WidgetInput,
    board: Board,
    widget: BoardWidget,
}

pub(super) fn plan(sources: &Sources<'_>, alerts: &[Alert], out: &mut Mailed) {
    // Each mijhar alert like a planned one stands for one of them, so a
    // second run adds nothing.
    let mut unmatched: Vec<_> = sources.state.alerts.iter().collect();
    let held_before = sources.state.alerts_held;
    for alert in alerts {
        let card = sources.card(alert.card_id);
        let name = card.map_or_else(
            || format!("البطاقة رقم {}", alert.card_id),
            |card| super::name(&card.name, "تنبيه"),
        );
        let skip = |reason, lost| Skipped {
            report: false,
            metabase_id: alert.id,
            name: name.clone(),
            reason,
            lost,
        };
        let (planned, widget_id) = match one(sources, alert, card, name.clone()) {
            Ok(planned) => planned,
            Err((reason, lost)) => {
                out.skipped.push(skip(reason, lost));
                continue;
            }
        };
        let twin = unmatched.iter().position(|held| {
            Some(held.widget_id) == widget_id
                && held.name == planned.name
                && held.op == planned.op
                && held.limit == planned.limit
        });
        if let Some(at) = twin {
            unmatched.swap_remove(at);
            out.existing_alerts += 1;
        } else if let Some(reason) = sources.source_refusal(&planned.dashboard) {
            out.skipped.push(skip(reason, planned.lost));
        } else if i64::try_from(held_before + out.alerts.len()).unwrap_or(i64::MAX) >= MAX_ALERTS {
            out.skipped.push(skip(SkipReason::Full, planned.lost));
        } else {
            out.alerts.push(planned);
        }
    }
}

/// The alert as mijhar would store it, and its widget's id when written.
fn one(
    sources: &Sources<'_>,
    alert: &Alert,
    card: Option<&Card>,
    name: String,
) -> Result<(PlannedAlert, Option<i64>), (SkipReason, Vec<Lost>)> {
    let none = Vec::new;
    let card = card.ok_or_else(|| (SkipReason::CardMissing, none()))?;
    let held = held(sources, card.id).map_err(|reason| (reason, none()))?;
    let mail = recipients::mail(&alert.channels, &sources.state.users)?;
    let (op, limit, value) = match condition(alert, card, &held.widget) {
        Ok(condition) => condition,
        Err(reason) => return Err((reason, mail.lost)),
    };
    if sources.state.creator().is_none() {
        return Err((SkipReason::NoAdmin, mail.lost));
    }
    let time = timing::alert(&mail.channel.schedules);
    let mut lost = mail.lost;
    lost.extend(time.changed.into_iter().map(Lost::Schedule));
    // An alert runs with no filter values, as a Metabase alert does.
    let no_values = PublicFilters::default();
    if super::needs_value(&held.widget.sql, &held.board.filters, &no_values) {
        lost.push(Lost::NeedsValue(held.widget.title.clone()));
    }
    let planned = PlannedAlert {
        metabase_id: alert.id,
        name,
        dashboard: held.key.clone(),
        card: held.card.clone(),
        value,
        op,
        limit,
        frequency: time.frequency,
        hour: time.hour,
        repeat: if alert.send_once {
            Repeat::Once
        } else {
            Repeat::Daily
        },
        recipients: mail.recipients,
        lost,
    };
    Ok((planned, held.widget.id))
}

/// The first dashboard, in Metabase's order, whose widget for the card is
/// there to watch. A refusal must stop the search even when a later
/// dashboard shows the same card.
fn held<'a>(sources: &Sources<'a>, card_id: i64) -> Result<Held<'a>, SkipReason> {
    let found = sources.boards.iter().find_map(|export| {
        let (_, card) = export.cards.iter().find(|(id, _)| *id == card_id)?;
        if let Some(reason) = sources.state.pin_refusal(&export.key) {
            return Some(Err(reason));
        }
        let board = sources.board(&export.key)?;
        let widget = board.find(card)?.clone();
        Some(Ok(Held {
            key: &export.key,
            card,
            board,
            widget,
        }))
    });
    found.unwrap_or_else(|| {
        Err(if sources.on_a_dashboard(card_id) {
            SkipReason::CardNotMoved
        } else {
            SkipReason::NoDashboard
        })
    })
}

/// "Results exist" watches a table's rows; a goal watches the card's number,
/// or the column its goal line crosses: any row above the goal is the
/// largest one above it, and any row below is the smallest.
fn condition(alert: &Alert, card: &Card, widget: &BoardWidget) -> Result<Condition, SkipReason> {
    let card_value = AlertValue::Card(NoColumn {});
    let (op, pick) = match alert.condition.as_deref() {
        Some("has_result") => {
            return match widget.chart {
                ChartType::Table => Ok((Op::Rows, None, card_value)),
                _ => Err(SkipReason::RowsNeedTable),
            };
        }
        Some("goal_above") => (Op::Gt, Pick::Max),
        Some("goal_below") => (Op::Lt, Pick::Min),
        _ => return Err(SkipReason::UnknownCondition),
    };
    let settings = &card.visualization_settings;
    let goal = match card.display.as_str() {
        "progress" => &settings.progress_goal,
        "line" | "area" | "bar" => &settings.graph_goal_value,
        _ => return Err(SkipReason::NoGoal),
    };
    let limit = goal
        .as_ref()
        .and_then(Value::as_number)
        .map(ToString::to_string)
        .filter(|text| Decimal::parse(text).is_some())
        .ok_or(SkipReason::NoGoal)?;
    let value = match widget.chart {
        ChartType::Kpi | ChartType::Progress | ChartType::Gauge => card_value,
        _ => AlertValue::Column(ColumnPick {
            column: widget.y.first().cloned().ok_or(SkipReason::NoColumn)?,
            pick,
        }),
    };
    Ok((op, Some(limit), value))
}
