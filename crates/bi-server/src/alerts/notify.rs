//! Who gets the message, and what it says. The recipients are judged now,
//! not when the alert was saved: someone who lost access to the card, was
//! deactivated, or stopped the alert from an earlier mail gets nothing.

use bi_store::repos::alerts::{Op, Recipient, Repeat};
use bi_store::repos::permissions;
use sqlx::types::chrono::NaiveDateTime;

use super::email::{AlertMail, Previous};
use super::format::percent;
use super::measure::{Measured, shape};
use super::{Rule, value::Shape};
use crate::error::AppError;
use crate::mail;
use crate::query::filters::FilterValues;
use crate::routes::card::Card;
use crate::routes::widgets::Target;
use crate::state::AppState;

/// The users a send goes to, and how many the alert has.
#[derive(Debug)]
pub struct Audience {
    /// Recipients who did not stop the alert, allowed or not.
    pub members: usize,
    pub targets: Vec<mail::Target>,
}

/// Judges every recipient who is still on the alert by the `run` rule of
/// `rbac.rs`, with the permissions they have this minute.
pub async fn audience(
    state: &AppState,
    card: &Card,
    recipients: &[Recipient],
) -> Result<Audience, AppError> {
    let mut audience = Audience {
        members: 0,
        targets: Vec::new(),
    };
    for recipient in recipients.iter().filter(|r| r.left_at.is_none()) {
        audience.members += 1;
        if !recipient.is_active {
            continue;
        }
        let perms = permissions::for_user(&state.pool, recipient.user_id).await?;
        if card.can_run(recipient.role, &perms) {
            audience.targets.push(mail::Target {
                user_id: recipient.user_id,
                name: recipient.name.clone(),
                email: recipient.email.clone(),
            });
        }
    }
    Ok(audience)
}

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
        Shape::Rows => false,
    };
    AlertMail {
        alert_name: about.name.to_owned(),
        project_name: card.project.name.clone(),
        dashboard_title: card.dashboard.title.clone(),
        op: about.op,
        limit: about.limit.map(str::to_owned),
        repeat: about.repeat,
        reading: measured.reading.clone(),
        previous,
        money,
        filters: filter_lines(card, &measured.values),
        open_url: dashboard_url(state, card, &measured.values),
        leave_url: about.leave_url.clone(),
        added_by: about.added_by.to_owned(),
        checked_at: now,
        offset: state.config.utc_offset,
    }
}

/// The dashboard's filters that have a value, as the label and the values.
fn filter_lines(card: &Card, values: &FilterValues) -> Vec<(String, String)> {
    card.dashboard
        .filters
        .iter()
        .filter_map(|filter| {
            let given = values.get(&filter.name).filter(|v| !v.is_empty())?;
            Some((filter.label.clone(), given.join("، ")))
        })
        .collect()
}

/// The dashboard with the same filters, as the page reads them from its
/// address.
fn dashboard_url(state: &AppState, card: &Card, values: &FilterValues) -> String {
    let mut url = format!(
        "{}dashboards/{}",
        state.config.public_url, card.dashboard.id
    );
    let mut separator = '?';
    for filter in &card.dashboard.filters {
        for value in values.get(&filter.name).into_iter().flatten() {
            url.push(separator);
            separator = '&';
            url.push_str(&percent(&filter.name));
            url.push('=');
            url.push_str(&percent(value));
        }
    }
    url
}

/// The page where a signed-in recipient stops an alert.
pub fn leave_url(state: &AppState, alert_id: i64) -> String {
    format!("{}alerts/{alert_id}/leave", state.config.public_url)
}
