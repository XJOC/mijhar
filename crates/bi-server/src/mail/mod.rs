//! Mail out of the server: the settings, one message built per recipient, and
//! delivery of a batch over one connection. Alerts and scheduled reports both
//! send through here.

pub mod audience;
mod columns;
pub mod config;
pub mod format;
pub mod frame;
pub mod links;
mod message;
mod send;
#[cfg(test)]
mod tests;

use std::sync::Arc;
use std::time::Duration;

use tokio::sync::{OwnedSemaphorePermit, Semaphore};

use crate::error::AppError;

pub(crate) use columns::Columns;
pub use message::Content;
pub(crate) use send::{Delivery, Target, deliver_checked};

pub(crate) enum Subscription {
    Alert(i64),
    Report(i64),
}

impl Subscription {
    // Read consent and the revision together, after the slower dashboard checks.
    pub(crate) async fn verify(
        self,
        pool: &sqlx::SqlitePool,
        target: &Target,
        revision: i64,
    ) -> Result<(), AppError> {
        let query = match self {
            Self::Alert(id) => sqlx::query_as(
                "SELECT f.revision, r.left_at IS NOT NULL, u.is_active, u.email \
                 FROM field_state f JOIN alert_recipients r ON r.alert_id = ? \
                 JOIN user_accounts u ON u.id = r.user_id \
                 WHERE f.id = 1 AND r.user_id = ?",
            )
            .bind(id),
            Self::Report(id) => sqlx::query_as(
                "SELECT f.revision, r.left_at IS NOT NULL, u.is_active, u.email \
                 FROM field_state f JOIN report_recipients r ON r.schedule_id = ? \
                 JOIN user_accounts u ON u.id = r.user_id \
                 WHERE f.id = 1 AND r.user_id = ?",
            )
            .bind(id),
        };
        let row: Option<(i64, bool, bool, String)> = query
            .bind(target.user_id)
            .fetch_optional(pool)
            .await
            .map_err(bi_store::StoreError::from)?;
        match row {
            Some((current, _, _, _)) if current != revision => Err(AppError::Forbidden),
            Some((_, true, _, _)) => Err(AppError::RecipientForbidden),
            Some((_, false, true, email)) if email == target.email => Ok(()),
            _ => Err(AppError::Forbidden),
        }
    }
}

impl Delivery {
    pub(crate) async fn send_to<'a, F: Future<Output = Result<Self, AppError>>>(
        &mut self,
        audience: &'a mut audience::Audience,
        send: impl Fn(&'a Target) -> F,
    ) -> Result<(), AppError> {
        let targets = &audience.targets;
        let batch = async {
            for target in targets {
                match send(target).await {
                    Ok(one) => {
                        self.sent += one.sent;
                        self.rejected.extend(one.rejected);
                    }
                    Err(AppError::RecipientForbidden) => {
                        audience.members = audience.members.saturating_sub(1);
                    }
                    Err(error) => return Err(error),
                }
            }
            Ok(())
        };
        tokio::time::timeout(send::BATCH_TIMEOUT, batch)
            .await
            .map_err(|_| AppError::SmtpUnavailable)?
    }
}

/// Why a batch did not go out, as the two codes the sender can know. A
/// recipient the server refuses is not one of these: it is counted in the
/// `Delivery`, and the rest of the batch goes on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum MailError {
    /// The server cannot be reached, took too long, or turned the whole
    /// message away for now. Worth trying again.
    #[error("the mail server is unavailable")]
    Unavailable,
    /// The server does not accept the user name and password. Trying again
    /// cannot help until someone changes the settings.
    #[error("the mail server refused the login")]
    AuthFailed,
}

impl MailError {
    pub fn code(self) -> &'static str {
        match self {
            Self::Unavailable => "smtp_unavailable",
            Self::AuthFailed => "smtp_auth_failed",
        }
    }

    /// Whether a later try can work without anyone changing something.
    pub fn is_retryable(self) -> bool {
        self == Self::Unavailable
    }
}

impl From<MailError> for AppError {
    fn from(err: MailError) -> Self {
        match err {
            MailError::Unavailable => Self::SmtpUnavailable,
            MailError::AuthFailed => Self::SmtpAuthFailed,
        }
    }
}

/// One mail job at a time: a scheduled run, a manual send or a test. The
/// cards inside a job take the shared query slots one after another, so this
/// is what keeps a send from holding more than one of them.
#[derive(Debug, Clone)]
pub struct Turn(Arc<Semaphore>);

impl Turn {
    pub fn new() -> Self {
        Self(Arc::new(Semaphore::new(1)))
    }

    /// Waits for the job before it, without limit: the scheduler has
    /// nothing better to do.
    pub async fn take(&self) -> Result<OwnedSemaphorePermit, AppError> {
        Arc::clone(&self.0)
            .acquire_owned()
            .await
            .map_err(|_| AppError::Internal("mail turn closed"))
    }

    /// For a request, which must not wait forever behind a long job.
    pub async fn take_within(&self, wait: Duration) -> Result<OwnedSemaphorePermit, AppError> {
        tokio::time::timeout(wait, self.take())
            .await
            .map_err(|_| AppError::ServerBusy)?
    }
}

#[cfg(test)]
mod subscription_tests {
    use super::*;

    #[tokio::test]
    async fn consent_is_channel_specific_but_revision_changes_stop_both() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::raw_sql(
            "CREATE TABLE field_state(id INTEGER, revision INTEGER);
             CREATE TABLE user_accounts(id INTEGER, is_active INTEGER, email TEXT);
             CREATE TABLE alert_recipients(alert_id INTEGER, user_id INTEGER, left_at TEXT);
             CREATE TABLE report_recipients(schedule_id INTEGER, user_id INTEGER, left_at TEXT);
             INSERT INTO field_state VALUES(1, 8);
             INSERT INTO user_accounts VALUES(9, 1, 'a@example.invalid');
             INSERT INTO alert_recipients VALUES(7, 9, NULL);
             INSERT INTO report_recipients VALUES(7, 9, NULL);",
        )
        .execute(&pool)
        .await
        .unwrap();
        let target = Target {
            user_id: 9,
            name: "A".into(),
            email: "a@example.invalid".into(),
        };
        let alert = || Subscription::Alert(7).verify(&pool, &target, 8);
        let report = || Subscription::Report(7).verify(&pool, &target, 8);
        alert().await.unwrap();
        report().await.unwrap();
        for other in [Subscription::Alert(8), Subscription::Report(8)] {
            assert!(matches!(
                other.verify(&pool, &target, 8).await,
                Err(AppError::Forbidden)
            ));
        }
        sqlx::query("UPDATE alert_recipients SET left_at = '2026-01-01'")
            .execute(&pool)
            .await
            .unwrap();
        assert!(matches!(alert().await, Err(AppError::RecipientForbidden)));
        report().await.unwrap();
        sqlx::query("UPDATE field_state SET revision = 9")
            .execute(&pool)
            .await
            .unwrap();
        assert!(matches!(alert().await, Err(AppError::Forbidden)));
        assert!(matches!(report().await, Err(AppError::Forbidden)));
    }
}
