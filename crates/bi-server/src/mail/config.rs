//! The mail settings from the environment (section 7, item 14). The password
//! is a type of its own, so no `Debug` of the config, log line or error can
//! carry it.

use lettre::message::Mailbox;
use openidconnect::url::Url;

use crate::config::{ConfigError, invalid};

pub const SMTP_URL_VAR: &str = "SMTP_URL";
pub const SMTP_USER_VAR: &str = "SMTP_USER";
pub const SMTP_PASSWORD_VAR: &str = "SMTP_PASSWORD";
pub const FROM_VAR: &str = "REPORTS_FROM";

const SMTPS_PORT: u16 = 465;
const SUBMISSION_PORT: u16 = 587;

/// How the connection is protected.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Security {
    /// `smtps://`: TLS from the first byte.
    Implicit,
    /// `smtp://` with a user: STARTTLS or no connection, so a password never
    /// crosses the network in the clear.
    StartTls,
    /// `smtp://` without a user, for an internal relay: STARTTLS when the
    /// server offers it, plain otherwise.
    Opportunistic,
    /// No TLS at all, for the tests' listener. Never built from the
    /// environment.
    #[cfg(test)]
    Plain,
}

/// A mail password. `Debug` shows nothing of it.
#[derive(Clone, PartialEq, Eq)]
pub struct SmtpPassword(String);

impl SmtpPassword {
    pub fn new(password: String) -> Self {
        Self(password)
    }

    pub(super) fn expose(&self) -> &str {
        &self.0
    }
}

impl std::fmt::Debug for SmtpPassword {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("SmtpPassword(..)")
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Login {
    pub user: String,
    pub password: SmtpPassword,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MailConfig {
    pub host: String,
    pub port: u16,
    pub security: Security,
    pub login: Option<Login>,
    pub from: Mailbox,
}

impl MailConfig {
    /// `None` when `SMTP_URL` is not set: mail stays off and says how to turn
    /// it on. The other variables are then not read, so a half-set group
    /// cannot stop a server that does not use mail.
    pub fn parse(
        url: Option<&str>,
        user: Option<String>,
        password: Option<String>,
        from: Option<&str>,
    ) -> Result<Option<Self>, ConfigError> {
        let Some(url) = url else {
            return Ok(None);
        };
        let url = Url::parse(url).map_err(|_| invalid(SMTP_URL_VAR, "not a URL"))?;
        let implicit = match url.scheme() {
            "smtps" => true,
            "smtp" => false,
            _ => return Err(invalid(SMTP_URL_VAR, "expected smtps:// or smtp://")),
        };
        let bare = url.has_host()
            && matches!(url.path(), "" | "/")
            && url.query().is_none()
            && url.fragment().is_none();
        if !bare {
            return Err(invalid(SMTP_URL_VAR, "expected smtp(s)://host[:port]"));
        }
        // The name and password belong in their own variables, where nothing
        // prints them with the address.
        if !url.username().is_empty() || url.password().is_some() {
            return Err(invalid(
                SMTP_URL_VAR,
                "no user name or password inside the URL; use SMTP_USER and SMTP_PASSWORD",
            ));
        }
        let host = url.host_str().unwrap_or_default().to_owned();
        let login = match (user, password) {
            (None, None) => None,
            (Some(user), Some(password)) => Some(Login {
                user,
                password: SmtpPassword::new(password),
            }),
            _ => return Err(ConfigError::Incomplete(SMTP_USER_VAR, SMTP_PASSWORD_VAR)),
        };
        let security = match (implicit, &login) {
            (true, _) => Security::Implicit,
            (false, Some(_)) => Security::StartTls,
            (false, None) => Security::Opportunistic,
        };
        let from = from
            .ok_or(ConfigError::Incomplete(SMTP_URL_VAR, FROM_VAR))?
            .parse::<Mailbox>()
            .map_err(|_| invalid(FROM_VAR, "expected an address such as reports@example.com"))?;
        Ok(Some(Self {
            host,
            port: url.port().unwrap_or(if implicit {
                SMTPS_PORT
            } else {
                SUBMISSION_PORT
            }),
            security,
            login,
            from,
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(url: &str, user: Option<&str>, password: Option<&str>) -> Result<MailConfig, String> {
        MailConfig::parse(
            Some(url),
            user.map(str::to_owned),
            password.map(str::to_owned),
            Some("Reports <reports@example.com>"),
        )
        .map(|config| config.unwrap())
        .map_err(|err| err.to_string())
    }

    #[test]
    fn without_a_url_mail_is_off_whatever_else_is_set() {
        let off = MailConfig::parse(None, Some("u".into()), None, Some("not an address"));
        assert_eq!(off.unwrap(), None);
    }

    #[test]
    fn a_secure_url_uses_tls_and_its_port_or_465() {
        let config = parse("smtps://mail.example.com", Some("u"), Some("p")).unwrap();
        assert_eq!(
            (config.host.as_str(), config.port, config.security),
            ("mail.example.com", 465, Security::Implicit)
        );
        assert_eq!(
            parse("smtps://mail.example.com:2465", None, None)
                .unwrap()
                .port,
            2465
        );
    }

    #[test]
    fn a_login_forces_starttls_and_no_login_leaves_it_optional() {
        let with = parse("smtp://mail.example.com:587", Some("u"), Some("p")).unwrap();
        assert_eq!((with.port, with.security), (587, Security::StartTls));
        let without = parse("smtp://relay.internal", None, None).unwrap();
        assert_eq!(
            (without.port, without.security),
            (587, Security::Opportunistic)
        );
        assert!(without.login.is_none());
    }

    #[test]
    fn the_user_and_the_password_come_together_and_never_inside_the_url() {
        for (url, user, password) in [
            ("smtps://u:secret-word@mail.example.com", None, None),
            ("smtps://u@mail.example.com", None, None),
            ("smtps://mail.example.com", Some("u"), None),
            ("smtps://mail.example.com", None, Some("secret-word")),
        ] {
            let err = parse(url, user, password).unwrap_err();
            assert!(!err.contains("secret-word"), "{err}");
            assert!(!err.contains("u@"), "{err}");
        }
        let err = parse("smtps://u:secret-word@mail.example.com", None, None).unwrap_err();
        assert!(err.contains(SMTP_URL_VAR), "{err}");
        let err = parse("smtps://mail.example.com", Some("u"), None).unwrap_err();
        assert!(
            err.contains(SMTP_USER_VAR) && err.contains(SMTP_PASSWORD_VAR),
            "{err}"
        );
    }

    #[test]
    fn other_urls_are_refused_naming_the_variable() {
        for url in [
            "http://mail.example.com",
            "mail.example.com",
            "smtp://mail.example.com/path",
            "smtp://mail.example.com?x=1",
            "smtp://",
        ] {
            let err = parse(url, None, None).unwrap_err();
            assert!(err.contains(SMTP_URL_VAR), "{url}: {err}");
        }
    }

    #[test]
    fn the_sender_is_required_and_must_be_an_address() {
        let none = MailConfig::parse(Some("smtps://m.example.com"), None, None, None);
        assert!(none.unwrap_err().to_string().contains(FROM_VAR));
        let bad = MailConfig::parse(Some("smtps://m.example.com"), None, None, Some("nobody"));
        let err = bad.unwrap_err().to_string();
        assert!(err.contains(FROM_VAR) && !err.contains("nobody"), "{err}");
        let config = parse("smtps://m.example.com", None, None).unwrap();
        assert_eq!(config.from.email.to_string(), "reports@example.com");
    }

    #[test]
    fn debug_never_shows_the_password() {
        let config = parse(
            "smtp://mail.example.com",
            Some("user"),
            Some("hunter2-marker"),
        )
        .unwrap();
        let shown = format!("{config:?} {:#?}", config.login);
        assert!(!shown.contains("hunter2-marker"), "{shown}");
        assert!(shown.contains("SmtpPassword(..)"));
    }
}
