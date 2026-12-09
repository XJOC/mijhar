//! What the alert and report routes share about recipients: how one is shown,
//! and the rule that each must be a user who may run what the message holds.

use std::collections::HashSet;

use bi_store::StoreError;
use bi_store::repos::alerts::{MAX_RECIPIENTS, Recipient};
use bi_store::repos::{permissions, users};
use serde::Serialize;
use sqlx::types::chrono::NaiveDateTime;

use crate::error::AppError;
use crate::routes::card::Card;
use crate::routes::input::require;
use crate::state::AppState;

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

/// Times go out as the store keeps them: UTC, `YYYY-MM-DD HH:MM:SS`.
pub fn timestamp(at: NaiveDateTime) -> String {
    at.format("%Y-%m-%d %H:%M:%S").to_string()
}

/// The recipients: one to 50, each a user who is active and may run every
/// card of the message, once. More than 50 is `409 conflict`, the store's
/// limit.
pub async fn check(state: &AppState, ids: &[i64], cards: &[Card]) -> Result<(), AppError> {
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
        if !user.is_active || !cards.iter().all(|card| card.can_run(user.role, &perms)) {
            return Err(AppError::RecipientForbidden);
        }
    }
    Ok(())
}
