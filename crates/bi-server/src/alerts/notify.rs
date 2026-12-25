//! What an alert's message says: the alert, the number and the card it came
//! from put together for the email. Who receives it is `mail::audience`.

use bi_store::repos::alerts::{Op, Repeat};
use sqlx::types::chrono::NaiveDateTime;

use super::email::{AlertMail, Previous};
use super::measure::{Measured, shape};
use super::{Rule, value::Shape};
use crate::mail::links;
use crate::routes::card::Card;
use crate::routes::widgets::Target;
use crate::state::AppState;

/// What the message is about, apart from the number.
#[derive(Debug, Clone)]
pub struct About<'a> {
    pub name: &'a str,
    pub op: Op,
    pub limit: Option<&'a str>,
    pub repeat: Repeat,
    /// Where a recipient stops the alert; a draft has no such page yet.
    pub leave_url: String,
    pub added_by: &'a str,
}

/// The card a message is about, and what reads it.
#[derive(Clone, Copy)]
pub struct Scope<'a> {
    pub state: &'a AppState,
    pub card: &'a Card,
    pub target: &'a Target,
    /// The name of the project the card's dashboard is in.
    pub project_name: &'a str,
    /// What follows an amount (`amount_unit`).
    pub amount_unit: &'a str,
}

pub fn compose(
    scope: &Scope<'_>,
    rule: &Rule<'_>,
    about: &About<'_>,
    measured: &Measured,
    previous: Option<Previous>,
    now: NaiveDateTime,
) -> AlertMail {
    let Scope {
        state,
        card,
        target,
        project_name,
        amount_unit,
    } = *scope;
    let money = match shape(rule, target) {
        Shape::Column { name, .. } => card
            .found
            .widget
            .visual_config
            .money
            .iter()
            .any(|m| m == name),
        Shape::Card { preferred } => preferred.is_some_and(|name| {
            card.found
                .widget
                .visual_config
                .money
                .iter()
                .any(|m| m == name)
        }),
        Shape::Rows { .. } => false,
    };
    AlertMail {
        alert_name: about.name.to_owned(),
        project_name: project_name.to_owned(),
        dashboard_title: card.dashboard.title.clone(),
        op: about.op,
        limit: about.limit.map(str::to_owned),
        repeat: about.repeat,
        reading: measured.reading.clone(),
        previous,
        unit: if money { amount_unit } else { "" }.to_owned(),
        filters: links::filter_lines(&card.dashboard, &measured.values),
        open_url: links::dashboard_url(state, &card.dashboard, &measured.values),
        leave_url: about.leave_url.clone(),
        added_by: about.added_by.to_owned(),
        checked_at: now,
        offset: state.config.utc_offset,
    }
}

/// The page where a signed-in recipient stops an alert.
pub fn leave_url(state: &AppState, alert_id: i64) -> String {
    format!("{}alerts/{alert_id}/leave", state.config.public_url)
}
