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

/// Longest wait on one step of the conversation.
const STEP_TIMEOUT: Duration = Duration::from_secs(30);
/// Longest a whole batch may take: a server that answers each step slowly
/// must not hold the mail turn for hours.
const BATCH_TIMEOUT: Duration = Duration::from_secs(300);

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
pub async fn deliver(
    config: &MailConfig,
    targets: &[Target],
    content: &Content,
) -> Result<Delivery, MailError> {
    if targets.is_empty() {
        return Ok(Delivery::default());
    }
    tokio::time::timeout(BATCH_TIMEOUT, send_all(config, targets, content))
        .await
        .map_err(|_| {
            tracing::warn!("mail batch timed out");
            MailError::Unavailable
        })?
}

async fn send_all(
    config: &MailConfig,
    targets: &[Target],
    content: &Content,
) -> Result<Delivery, MailError> {
    let mut conn = connect(config).await?;
    let mut delivery = Delivery::default();
    for target in targets {
        match send_to(config, &mut conn, target, content).await {
            Ok(true) => delivery.sent += 1,
            Ok(false) => delivery.rejected.push(target.user_id),
            Err(err) => {
                conn.abort().await;
                return Err(err);
            }
        }
    }
    // The messages are delivered; a server that fails the goodbye has not
    // undone them.
    if let Err(err) = conn.quit().await {
        tracing::debug!(kind = kind(&err), "mail server did not answer QUIT");
    }
    Ok(delivery)
}

/// `true` when the server took the message, `false` when it refused the
/// recipient (twice) or the address is not one.
async fn send_to(
    config: &MailConfig,
    conn: &mut AsyncSmtpConnection,
    target: &Target,
    content: &Content,
) -> Result<bool, MailError> {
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
        conn.command(Mail::new(envelope.from().cloned(), vec![]))
            .await
            .map_err(|err| conversation_failed(&err))?;
        let mut accepted = true;
        for recipient in envelope.to() {
            match conn.command(Rcpt::new(recipient.clone(), vec![])).await {
                Ok(_) => {}
                Err(err) if err.is_permanent() || err.is_transient() => {
                    tracing::info!(
                        user_id = target.user_id,
                        kind = kind(&err),
                        "recipient refused"
                    );
                    accepted = false;
                }
                Err(err) => return Err(conversation_failed(&err)),
            }
        }
        if !accepted {
            conn.command(Rset)
                .await
                .map_err(|err| conversation_failed(&err))?;
            continue;
        }
        conn.command(Data)
            .await
            .map_err(|err| conversation_failed(&err))?;
        conn.message(&bytes)
            .await
            .map_err(|err| conversation_failed(&err))?;
        return Ok(true);
    }
    Ok(false)
}

/// A name for a header: no control characters, so it cannot add a line.
fn clean_name(name: &str) -> String {
    name.chars().filter(|c| !c.is_control()).collect()
}

async fn connect(config: &MailConfig) -> Result<AsyncSmtpConnection, MailError> {
    let hello = ClientId::default();
    let server = (config.host.as_str(), config.port);
    let tls = || TlsParameters::new(config.host.clone()).map_err(|err| connect_failed(&err));
    let mut conn = match config.security {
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
    .map_err(|err| connect_failed(&err))?;
    let upgrade = match config.security {
        Security::StartTls => true,
        Security::Opportunistic => conn.can_starttls(),
        Security::Implicit => false,
        #[cfg(test)]
        Security::Plain => false,
    };
    if upgrade {
        conn.starttls(tls()?, &hello)
            .await
            .map_err(|err| connect_failed(&err))?;
    }
    if let Some(login) = &config.login {
        let credentials = Credentials::new(login.user.clone(), login.password.expose().to_owned());
        conn.auth(&[Mechanism::Plain, Mechanism::Login], &credentials)
            .await
            .map_err(|err| login_failed(&err))?;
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
