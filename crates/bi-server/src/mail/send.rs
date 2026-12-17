//! Delivery of one message to each of several recipients over one SMTP
//! connection, which the batch opens and closes itself.
//!
//! The connection is driven command by command rather than through
//! `AsyncSmtpTransport`: the transport opens a connection per message unless
//! its `pool` feature is on, and it drops the connection when one recipient
//! is refused, which here must only skip that recipient.

use std::time::Duration;

use lettre::message::Mailbox;
use lettre::transport::smtp::Error as SmtpError;
use lettre::transport::smtp::authentication::{Credentials, Mechanism};
use lettre::transport::smtp::client::{AsyncSmtpConnection, TlsParameters};
use lettre::transport::smtp::commands::{Data, Mail, Rcpt, Rset};
use lettre::transport::smtp::extension::ClientId;

use super::MailError;
use super::config::{MailConfig, Security};
use super::message::{self, Content};
use crate::error::AppError;

/// Longest wait on one step of the conversation.
const STEP_TIMEOUT: Duration = Duration::from_secs(30);
/// Longest a whole batch may take: a server that answers each step slowly
/// must not hold the mail turn for hours.
pub(super) const BATCH_TIMEOUT: Duration = Duration::from_secs(300);

/// A user the message is for.
#[derive(Debug, Clone)]
pub struct Target {
    pub user_id: i64,
    pub name: String,
    pub email: String,
}

/// How a batch went: what the server took, and whom it refused.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Delivery {
    pub sent: usize,
    /// Users whose address the server refused, or that is not an address.
    pub rejected: Vec<i64>,
}

/// Sends `content` to each of `targets`, a message each. A recipient the
/// server refuses is tried once more, then left in `rejected`. A failure of
/// the connection, the login or the conversation stops the batch.
#[cfg(test)]
pub(super) async fn deliver(
    config: &MailConfig,
    targets: &[Target],
    content: &Content,
) -> Result<Delivery, MailError> {
    batch(config, targets, content, || async { Ok(()) }).await
}

pub(crate) async fn deliver_checked<F: Future<Output = Result<(), AppError>>>(
    config: &MailConfig,
    target: &Target,
    content: &Content,
    check: impl Fn() -> F,
) -> Result<Delivery, AppError> {
    batch(config, std::slice::from_ref(target), content, check).await
}

async fn batch<E: From<MailError>, F: Future<Output = Result<(), E>>>(
    config: &MailConfig,
    targets: &[Target],
    content: &Content,
    check: impl Fn() -> F,
) -> Result<Delivery, E> {
    if targets.is_empty() {
        return Ok(Delivery::default());
    }
    tokio::time::timeout(BATCH_TIMEOUT, send_all(config, targets, content, &check))
        .await
        .map_err(|_| {
            tracing::warn!("mail batch timed out");
            MailError::Unavailable
        })?
}

async fn send_all<E: From<MailError>, F: Future<Output = Result<(), E>>>(
    config: &MailConfig,
    targets: &[Target],
    content: &Content,
    check: &impl Fn() -> F,
) -> Result<Delivery, E> {
    let mut conn = connect(config, check).await?;
    let mut delivery = Delivery::default();
    for target in targets {
        // Drop on denial: after DATA even a reset command would be body text.
        if send_to(config, &mut conn, target, content, check).await? {
            delivery.sent += 1;
        } else {
            delivery.rejected.push(target.user_id);
        }
    }
    // The messages are delivered; a server that fails the goodbye has not
    // undone them.
    if let Err(err) = conn.quit().await {
        tracing::debug!(kind = kind(&err), "mail server did not answer QUIT");
    }
    Ok(delivery)
}

// The step is still unpolled while the check runs. A concurrent withdrawal
// also takes precedence over a transport error that would schedule a retry.
async fn guarded<T, E: From<MailError>, F: Future<Output = Result<(), E>>>(
    check: &impl Fn() -> F,
    step: impl Future<Output = Result<T, MailError>>,
) -> Result<T, E> {
    check().await?;
    match step.await {
        Ok(value) => Ok(value),
        Err(error) => {
            check().await?;
            Err(error.into())
        }
    }
}

async fn command<T>(step: impl Future<Output = Result<T, SmtpError>>) -> Result<(), MailError> {
    step.await
        .map(|_| ())
        .map_err(|err| conversation_failed(&err))
}

async fn send_to<E: From<MailError>, F: Future<Output = Result<(), E>>>(
    config: &MailConfig,
    conn: &mut AsyncSmtpConnection,
    target: &Target,
    content: &Content,
    check: &impl Fn() -> F,
) -> Result<bool, E> {
    check().await?;
    let Ok(address) = target.email.parse() else {
        return Ok(false);
    };
    let to = Mailbox::new(Some(clean_name(&target.name)), address);
    let Some(message) = message::build(&config.from, to, content) else {
        return Ok(false);
    };
    let bytes = message.formatted();
    let envelope = message.envelope();
    for _attempt in 0..2 {
        let mail = Mail::new(envelope.from().cloned(), vec![]);
        guarded(check, command(conn.command(mail))).await?;
        let mut accepted = true;
        for recipient in envelope.to() {
            let rcpt = Rcpt::new(recipient.clone(), vec![]);
            accepted &= guarded(check, async {
                match conn.command(rcpt).await {
                    Ok(_) => Ok(true),
                    Err(err) if err.is_permanent() || err.is_transient() => {
                        tracing::info!(
                            user_id = target.user_id,
                            kind = kind(&err),
                            "recipient refused"
                        );
                        Ok(false)
                    }
                    Err(err) => Err(conversation_failed(&err)),
                }
            })
            .await?;
        }
        if !accepted {
            guarded(check, command(conn.command(Rset))).await?;
            continue;
        }
        guarded(check, command(conn.command(Data))).await?;
        guarded(check, command(conn.message(&bytes))).await?;
        return Ok(true);
    }
    check().await?;
    Ok(false)
}

/// A name for a header: no control characters, so it cannot add a line.
fn clean_name(name: &str) -> String {
    name.chars().filter(|c| !c.is_control()).collect()
}

async fn connect<E: From<MailError>, F: Future<Output = Result<(), E>>>(
    config: &MailConfig,
    check: &impl Fn() -> F,
) -> Result<AsyncSmtpConnection, E> {
    let hello = ClientId::default();
    let server = (config.host.as_str(), config.port);
    let tls = || TlsParameters::new(config.host.clone()).map_err(|err| connect_failed(&err));
    let mut conn = guarded(check, async {
        match config.security {
            Security::Implicit => {
                AsyncSmtpConnection::connect_tokio1(
                    server,
                    Some(STEP_TIMEOUT),
                    &hello,
                    Some(tls()?),
                    None,
                )
                .await
            }
            _ => {
                AsyncSmtpConnection::connect_tokio1(server, Some(STEP_TIMEOUT), &hello, None, None)
                    .await
            }
        }
        .map_err(|err| connect_failed(&err))
    })
    .await?;
    let upgrade = match config.security {
        Security::StartTls => true,
        Security::Opportunistic => conn.can_starttls(),
        Security::Implicit => false,
        #[cfg(test)]
        Security::Plain => false,
    };
    if upgrade {
        guarded(check, async {
            conn.starttls(tls()?, &hello)
                .await
                .map_err(|err| connect_failed(&err))
        })
        .await?;
    }
    if let Some(login) = &config.login {
        let credentials = Credentials::new(login.user.clone(), login.password.expose().to_owned());
        guarded(check, async {
            conn.auth(&[Mechanism::Plain, Mechanism::Login], &credentials)
                .await
                .map_err(|err| login_failed(&err))
        })
        .await?;
    }
    Ok(conn)
}

fn connect_failed(err: &SmtpError) -> MailError {
    tracing::warn!(kind = kind(err), "mail connection failed");
    MailError::Unavailable
}

/// A refused name or password is the settings' fault; a login that could not
/// be tried because the connection broke is the network's.
fn login_failed(err: &SmtpError) -> MailError {
    tracing::warn!(kind = kind(err), "mail login failed");
    if err.is_permanent() || err.is_client() {
        MailError::AuthFailed
    } else {
        MailError::Unavailable
    }
}

fn conversation_failed(err: &SmtpError) -> MailError {
    tracing::warn!(kind = kind(err), "mail conversation failed");
    MailError::Unavailable
}

/// What went wrong, in words of ours: the server's own text can name the
/// account, so it is not logged.
fn kind(err: &SmtpError) -> &'static str {
    if err.is_timeout() {
        "timeout"
    } else if err.is_tls() {
        "tls"
    } else if err.is_permanent() {
        "permanent"
    } else if err.is_transient() {
        "transient"
    } else if err.is_client() {
        "client"
    } else {
        "network"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn withdrawal_after_data_blocks_body() {
        use std::cell::Cell;
        let writes = Cell::new(0);
        let allowed = Cell::new(true);
        let check = || async {
            allowed
                .get()
                .then_some(())
                .ok_or(AppError::RecipientForbidden)
        };
        guarded(&check, async {
            allowed.set(false);
            Ok(())
        })
        .await
        .unwrap();
        let result = guarded(&check, async {
            writes.set(writes.get() + 1);
            Ok(())
        })
        .await;
        assert!(matches!(result, Err(AppError::RecipientForbidden)));
        assert_eq!(writes.get(), 0);
    }

    #[tokio::test]
    async fn revocation_while_waiting_prevents_transport_retry() {
        use std::cell::Cell;
        let revoked = Cell::new(false);
        let check = || async {
            if revoked.get() {
                Err(AppError::Forbidden)
            } else {
                Ok(())
            }
        };
        let result = guarded(&check, async {
            revoked.set(true);
            Err::<(), _>(MailError::Unavailable)
        })
        .await;
        assert!(matches!(result, Err(AppError::Forbidden)));
    }
}
