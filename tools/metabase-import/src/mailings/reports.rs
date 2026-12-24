//! Metabase dashboard subscriptions as mijhar scheduled reports.

use bi_store::json_fields::PublicFilters;
use bi_store::repos::reports::{Cadence, MAX_REPORTS, Weekdays};

use super::board::Key;
use super::export::Subscription;
use super::{
    Lost, MailOption, Mailed, SkipReason, Skipped, Sources, Unmoved, recipients, timing, values,
};

#[derive(Debug)]
pub(crate) struct PlannedReport {
    pub(crate) metabase_id: i64,
    pub(crate) name: String,
    pub(crate) dashboard: Key,
    pub(crate) cadence: Cadence,
    pub(crate) weekdays: Weekdays,
    pub(crate) month_day: Option<i64>,
    pub(crate) hour: i64,
    pub(crate) filters: PublicFilters,
    pub(crate) recipients: Vec<i64>,
    pub(crate) lost: Vec<Lost>,
}

pub(super) fn plan(sources: &Sources<'_>, subscriptions: &[Subscription], out: &mut Mailed) {
    // As with alerts: each report like a planned one stands for one of them.
    let mut unmatched: Vec<_> = sources.state.reports.iter().collect();
    let held_before = sources.state.reports_held;
    for subscription in subscriptions {
        let dashboard = subscription
            .dashboard_id
            .and_then(|id| sources.dashboard(id));
        let title = dashboard.map_or("تقرير", |dashboard| dashboard.name.as_str());
        let name = subscription.name.as_deref().unwrap_or(title);
        let name = super::name(name, title);
        let options = options(subscription);
        if !options.is_empty() {
            out.unmoved.push(Unmoved {
                metabase_id: subscription.id,
                name: name.clone(),
                options,
            });
        }
        let skip = |reason, lost| Skipped {
            report: true,
            metabase_id: subscription.id,
            name: name.clone(),
            reason,
            lost,
        };
        let (planned, dashboard_id) = match one(sources, subscription, name.clone()) {
            Ok(planned) => planned,
            Err((reason, lost)) => {
                out.skipped.push(skip(reason, lost));
                continue;
            }
        };
        let twin = unmatched
            .iter()
            .position(|held| Some(held.dashboard_id) == dashboard_id && held.name == planned.name);
        if let Some(at) = twin {
            unmatched.swap_remove(at);
            out.existing_reports += 1;
        } else if let Some(reason) = sources.source_refusal(&planned.dashboard) {
            out.skipped.push(skip(reason, planned.lost));
        } else if i64::try_from(held_before + out.reports.len()).unwrap_or(i64::MAX) >= MAX_REPORTS
        {
            out.skipped.push(skip(SkipReason::Full, planned.lost));
        } else {
            out.reports.push(planned);
        }
    }
}

fn options(subscription: &Subscription) -> Vec<MailOption> {
    [
        (subscription.skip_if_empty, MailOption::SkipIfEmpty),
        (subscription.csv, MailOption::Csv),
        (subscription.xlsx, MailOption::Xlsx),
    ]
    .into_iter()
    .filter_map(|(set, option)| set.then_some(option))
    .collect()
}

/// The report as mijhar would store it, and its dashboard's id when written.
fn one(
    sources: &Sources<'_>,
    subscription: &Subscription,
    name: String,
) -> Result<(PlannedReport, Option<i64>), (SkipReason, Vec<Lost>)> {
    let none = Vec::new;
    let id = subscription
        .dashboard_id
        .ok_or_else(|| (SkipReason::NotDashboard, none()))?;
    let of_id = sources.boards.iter().find(|board| board.metabase_id == id);
    if let Some(reason) = of_id.and_then(|export| sources.state.pin_refusal(&export.key)) {
        return Err((reason, none()));
    }
    let (export, dashboard, board) = of_id
        .and_then(|export| {
            let board = sources.board(&export.key)?;
            Some((export, sources.dashboard(id)?, board))
        })
        .filter(|(_, _, board)| !board.widgets.is_empty())
        .ok_or_else(|| (SkipReason::DashboardNotMoved, none()))?;
    let mail = recipients::mail(&subscription.channels, &sources.state.users)?;
    if sources.state.creator().is_none() {
        return Err((SkipReason::NoAdmin, mail.lost));
    }
    let slot = timing::report(&mail.channel.schedules);
    let (filters, dropped) = values::apply(
        &dashboard.parameters,
        &subscription.parameters,
        &export.links,
        &board.filters,
    );
    let mut lost = mail.lost;
    lost.extend(slot.changed.into_iter().map(Lost::Schedule));
    lost.extend(dropped.into_iter().map(Lost::Filter));
    lost.extend(
        board
            .widgets
            .iter()
            .filter(|widget| super::needs_value(&widget.sql, &board.filters, &filters))
            .map(|widget| Lost::NeedsValue(widget.title.clone())),
    );
    let planned = PlannedReport {
        metabase_id: subscription.id,
        name,
        dashboard: export.key.clone(),
        cadence: slot.cadence,
        weekdays: slot.weekdays,
        month_day: slot.month_day,
        hour: slot.hour,
        filters,
        recipients: mail.recipients,
        lost,
    };
    Ok((planned, board.id))
}
