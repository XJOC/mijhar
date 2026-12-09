//! Who gets an imported alert or report: the addresses of its email channel
//! that are active mijhar users. Whether each may open the dashboard is not
//! judged here: the server judges it when the admin saves and at every send.

use bi_store::models::User;
use bi_store::repos::alerts::MAX_RECIPIENTS;

use super::export::Channel;
use super::{Lost, SkipReason};

pub(super) struct Mail<'a> {
    /// The email channel that is carried over.
    pub(super) channel: &'a Channel,
    pub(super) recipients: Vec<i64>,
    /// The other channels and the recipients left out.
    pub(super) lost: Vec<Lost>,
}

pub(super) fn mail<'a>(
    channels: &'a [Channel],
    users: &[User],
) -> Result<Mail<'a>, (SkipReason, Vec<Lost>)> {
    let email = channels.iter().enumerate().find(|(_, c)| c.kind == "email");
    let Some((at, channel)) = email else {
        let kinds = channels.iter().map(|c| c.kind.clone()).collect();
        return Err((SkipReason::NoEmailChannel(kinds), Vec::new()));
    };
    let mut lost: Vec<Lost> = channels
        .iter()
        .enumerate()
        .filter(|(other, _)| *other != at)
        .map(|(_, channel)| Lost::Channel(channel.kind.clone()))
        .collect();
    if channel.unresolved > 0 {
        lost.push(Lost::NoAddress(channel.unresolved));
    }
    let mut recipients = Vec::new();
    for email in &channel.recipients {
        let user = users
            .iter()
            .find(|user| user.email.eq_ignore_ascii_case(email.trim()));
        match user {
            None => lost.push(Lost::NotAUser(email.clone())),
            Some(user) if !user.is_active => lost.push(Lost::Deactivated(email.clone())),
            Some(user) if recipients.contains(&user.id) => {}
            Some(_) if recipients.len() >= MAX_RECIPIENTS => {
                lost.push(Lost::OverLimit(email.clone()));
            }
            Some(user) => recipients.push(user.id),
        }
    }
    if recipients.is_empty() {
        return Err((SkipReason::NoRecipients, lost));
    }
    Ok(Mail {
        channel,
        recipients,
        lost,
    })
}
