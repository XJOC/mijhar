//! Mail out of the server: the settings, one message built per recipient, and
//! delivery of a batch over one connection. Alerts and scheduled reports both
//! send through here.

pub mod audience;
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

pub use message::Content;
pub use send::{Delivery, Target, deliver};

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
