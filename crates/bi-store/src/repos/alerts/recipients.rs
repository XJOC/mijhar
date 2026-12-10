//! Who an alert is mailed to: the list the admin writes, and the one change a
//! recipient makes to it, leaving.

use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, Sqlite, SqlitePool, Transaction};

use crate::error::StoreError;
use crate::models::Role;

/// A recipient with what the send needs to decide whether to mail them.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct Recipient {
    pub user_id: i64,
    pub name: String,
    pub email: String,
    pub role: Role,
    pub is_active: bool,
    /// When the user stopped the alert from the email.
    pub left_at: Option<NaiveDateTime>,
}

/// New users join; a user already in the list is left as they are.
pub(super) async fn add_recipients(
    tx: &mut Transaction<'_, Sqlite>,
    alert_id: i64,
    user_ids: &[i64],
) -> Result<(), StoreError> {
    for user_id in user_ids {
        sqlx::query("INSERT OR IGNORE INTO alert_recipients (alert_id, user_id) VALUES (?, ?)")
            .bind(alert_id)
            .bind(user_id)
            .execute(&mut **tx)
            .await?;
    }
    Ok(())
}

/// The alert's recipients by name, at most `MAX_RECIPIENTS`.
pub async fn recipients(pool: &SqlitePool, alert_id: i64) -> Result<Vec<Recipient>, StoreError> {
    let rows = sqlx::query_as(
        "SELECT r.user_id, u.name, u.email, u.role, u.is_active, r.left_at \
         FROM alert_recipients r JOIN user_accounts u ON u.id = r.user_id \
         WHERE r.alert_id = ? ORDER BY u.name, u.email",
    )
    .bind(alert_id)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

/// The name of the alert a user receives, for the page that confirms they
/// stop it. A user who is not a recipient, or an alert that is not there, is
/// `NotFound`: the answer does not say which.
pub async fn name_for_recipient(
    pool: &SqlitePool,
    alert_id: i64,
    user_id: i64,
) -> Result<String, StoreError> {
    let name = sqlx::query_scalar(
        "SELECT a.name FROM alerts a JOIN alert_recipients r ON r.alert_id = a.id \
         WHERE a.id = ? AND r.user_id = ?",
    )
    .bind(alert_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?;
    name.ok_or(StoreError::NotFound)
}

/// Stops the mail to one recipient. Doing it twice is the same as once.
pub async fn leave(pool: &SqlitePool, alert_id: i64, user_id: i64) -> Result<(), StoreError> {
    let done = sqlx::query(
        "UPDATE alert_recipients SET left_at = COALESCE(left_at, datetime('now')) \
         WHERE alert_id = ? AND user_id = ?",
    )
    .bind(alert_id)
    .bind(user_id)
    .execute(pool)
    .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}
