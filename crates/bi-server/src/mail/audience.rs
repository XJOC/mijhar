//! Who a message goes to. The recipients are judged now, not when the alert
//! or report was saved: someone who lost access to a card, was deactivated,
//! or stopped the mail from an earlier message gets nothing.

use bi_store::repos::alerts::Recipient;
use bi_store::repos::{folders, permissions};

use super::Target;
use crate::error::AppError;
use crate::rbac::FolderAccess;
use crate::routes::card::Card;
use crate::state::AppState;

/// The users a send goes to, and how many the alert or report has.
#[derive(Debug)]
pub struct Audience {
    /// Recipients who did not stop the mail, allowed or not.
    pub members: usize,
    pub targets: Vec<Target>,
}

/// Judges every recipient who is still on the list by the `run` rule of
/// `rbac.rs`, with the permissions they have this minute. A message that
/// shows several cards goes only to someone who may run every one of them,
/// since its content is the same for everybody.
pub async fn audience(
    state: &AppState,
    cards: &[Card],
    recipients: &[Recipient],
) -> Result<Audience, AppError> {
    let mut audience = Audience {
        members: 0,
        targets: Vec::new(),
    };
    let tree = folders::tree(&state.pool).await?;
    for recipient in recipients.iter().filter(|r| r.left_at.is_none()) {
        audience.members += 1;
        if !recipient.is_active {
            continue;
        }
        let perms = permissions::for_user(&state.pool, recipient.user_id).await?;
        let access = FolderAccess::new(recipient.role, &perms, &tree);
        if cards
            .iter()
            .all(|card| card.check_run(recipient.role, &access).is_ok())
        {
            audience.targets.push(Target {
                user_id: recipient.user_id,
                name: recipient.name.clone(),
                email: recipient.email.clone(),
            });
        }
    }
    Ok(audience)
}
