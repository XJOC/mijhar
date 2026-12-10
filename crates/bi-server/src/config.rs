use std::env::{self, VarError};
use std::net::SocketAddr;
use std::path::PathBuf;

use openidconnect::url::Url;
use openidconnect::{ClientId, ClientSecret, IssuerUrl};

use crate::dates::UtcOffset;
use crate::mail::config::{FROM_VAR, MailConfig, SMTP_PASSWORD_VAR, SMTP_URL_VAR, SMTP_USER_VAR};
use crate::secret::SecretKey;

const BIND_ADDR_VAR: &str = "BIND_ADDR";
const DATABASE_PATH_VAR: &str = "DATABASE_PATH";
const PUBLIC_URL_VAR: &str = "PUBLIC_URL";
const OIDC_ISSUER_VAR: &str = "OIDC_ISSUER_URL";
const OIDC_CLIENT_ID_VAR: &str = "OIDC_CLIENT_ID";
const OIDC_CLIENT_SECRET_VAR: &str = "OIDC_CLIENT_SECRET";
const ALLOWED_DOMAINS_VAR: &str = "ALLOWED_EMAIL_DOMAINS";
const MAX_QUERIES_VAR: &str = "MAX_CONCURRENT_QUERIES";
const SECRET_KEY_VAR: &str = "SECRET_KEY";
const UTC_OFFSET_VAR: &str = "REPORTS_UTC_OFFSET";

/// Loopback by default: the server is meant to sit behind a reverse proxy.
const DEFAULT_BIND_ADDR: &str = "127.0.0.1:8080";
const DEFAULT_DATABASE_PATH: &str = "mijhar.db";
const DEFAULT_PUBLIC_URL: &str = "http://localhost:8080";
const DEFAULT_OIDC_ISSUER: &str = "https://accounts.google.com";
/// Each running query holds up to its project's `max_bytes` of output, so
/// this times 8 MB is the peak the default settings allow.
const DEFAULT_MAX_QUERIES: usize = 4;

#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("{0} is not valid UTF-8")]
    NotUnicode(&'static str),
    #[error("{name} is not valid: {reason}")]
    Invalid {
        name: &'static str,
        reason: &'static str,
    },
    #[error("{0} and {1} must be set together")]
    Incomplete(&'static str, &'static str),
}

#[derive(Debug, Clone)]
pub struct Config {
    pub bind_addr: SocketAddr,
    pub database_path: PathBuf,
    /// The address users open in the browser, e.g. `https://bi.example.com`.
    /// It is the only accepted `Origin` and the base of the OIDC redirect.
    pub public_url: Url,
    /// `None` leaves OIDC off; only `dev-login` can then create sessions.
    pub oidc: Option<OidcConfig>,
    /// Lowercase domains without `@`. Empty means every domain is allowed.
    pub allowed_email_domains: Vec<String>,
    /// Queries on project databases running at once, server-wide.
    pub max_concurrent_queries: usize,
    /// Protects project database passwords. `None` is allowed: projects that
    /// connect through `env_url_key` need no key.
    pub secret_key: Option<SecretKey>,
    /// `None` leaves alerts and reports unable to send, and the routes that
    /// would send answer `mail_not_configured`.
    pub mail: Option<MailConfig>,
    /// The zone the hours of alerts and reports are read in.
    pub utc_offset: UtcOffset,
}

/// `ClientSecret` redacts itself in `Debug`, so the config can be logged.
#[derive(Debug, Clone)]
pub struct OidcConfig {
    pub issuer: IssuerUrl,
    pub client_id: ClientId,
    pub client_secret: ClientSecret,
}

impl Config {
    pub fn from_env() -> Result<Self, ConfigError> {
        Self::from_vars(env_var)
    }

    /// Reads every setting through `var`, so tests need not touch the
    /// process environment.
    fn from_vars(
        var: impl Fn(&'static str) -> Result<Option<String>, ConfigError>,
    ) -> Result<Self, ConfigError> {
        let bind_addr = var(BIND_ADDR_VAR)?
            .as_deref()
            .unwrap_or(DEFAULT_BIND_ADDR)
            .parse()
            .map_err(|_| invalid(BIND_ADDR_VAR, "expected host:port"))?;
        let database_path = var(DATABASE_PATH_VAR)?
            .map_or_else(|| PathBuf::from(DEFAULT_DATABASE_PATH), PathBuf::from);
        let public_url = parse_public_url(var(PUBLIC_URL_VAR)?.as_deref())?;
        let oidc = parse_oidc(
            var(OIDC_ISSUER_VAR)?,
            var(OIDC_CLIENT_ID_VAR)?,
            var(OIDC_CLIENT_SECRET_VAR)?,
        )?;
        let allowed_email_domains = parse_domains(var(ALLOWED_DOMAINS_VAR)?.as_deref());
        let max_concurrent_queries =
            match var(MAX_QUERIES_VAR)? {
                None => DEFAULT_MAX_QUERIES,
                Some(raw) => raw.parse().ok().filter(|slots| *slots > 0).ok_or_else(|| {
                    invalid(MAX_QUERIES_VAR, "expected a whole number above zero")
                })?,
            };
        let secret_key = var(SECRET_KEY_VAR)?
            .map(|raw| {
                SecretKey::from_hex(&raw)
                    .ok_or_else(|| invalid(SECRET_KEY_VAR, "expected 64 hexadecimal characters"))
            })
            .transpose()?;
        let mail = MailConfig::parse(
            var(SMTP_URL_VAR)?.as_deref(),
            var(SMTP_USER_VAR)?,
            var(SMTP_PASSWORD_VAR)?,
            var(FROM_VAR)?.as_deref(),
        )?;
        let utc_offset = match var(UTC_OFFSET_VAR)? {
            None => UtcOffset::UTC,
            Some(raw) => UtcOffset::parse(&raw)
                .ok_or_else(|| invalid(UTC_OFFSET_VAR, "expected an offset such as +03:00"))?,
        };
        Ok(Self {
            bind_addr,
            database_path,
            public_url,
            oidc,
            allowed_email_domains,
            max_concurrent_queries,
            secret_key,
            mail,
            utc_offset,
        })
    }

    /// The `Origin` header value a browser sends from `public_url`.
    pub fn public_origin(&self) -> String {
        self.public_url.origin().ascii_serialization()
    }
}

/// An unset or blank variable is `None`.
fn env_var(name: &'static str) -> Result<Option<String>, ConfigError> {
    match env::var(name) {
        Ok(raw) if raw.trim().is_empty() => Ok(None),
        Ok(raw) => Ok(Some(raw.trim().to_owned())),
        Err(VarError::NotPresent) => Ok(None),
        Err(VarError::NotUnicode(_)) => Err(ConfigError::NotUnicode(name)),
    }
}

pub(crate) fn invalid(name: &'static str, reason: &'static str) -> ConfigError {
    ConfigError::Invalid { name, reason }
}

/// Only a bare origin is accepted: the API, the cookies and the OIDC redirect
/// all assume the app is served from `/`.
fn parse_public_url(raw: Option<&str>) -> Result<Url, ConfigError> {
    let url = Url::parse(raw.unwrap_or(DEFAULT_PUBLIC_URL))
        .map_err(|_| invalid(PUBLIC_URL_VAR, "not a URL"))?;
    let bare = matches!(url.scheme(), "http" | "https")
        && url.has_host()
        && url.path() == "/"
        && url.query().is_none()
        && url.fragment().is_none()
        && url.username().is_empty()
        && url.password().is_none();
    if !bare {
        return Err(invalid(PUBLIC_URL_VAR, "expected http(s)://host[:port]"));
    }
    Ok(url)
}

fn parse_oidc(
    issuer: Option<String>,
    client_id: Option<String>,
    client_secret: Option<String>,
) -> Result<Option<OidcConfig>, ConfigError> {
    let (client_id, client_secret) = match (client_id, client_secret) {
        (None, None) => return Ok(None),
        (Some(id), Some(secret)) => (id, secret),
        _ => {
            return Err(ConfigError::Incomplete(
                OIDC_CLIENT_ID_VAR,
                OIDC_CLIENT_SECRET_VAR,
            ));
        }
    };
    let issuer = IssuerUrl::new(issuer.unwrap_or_else(|| DEFAULT_OIDC_ISSUER.to_owned()))
        .map_err(|_| invalid(OIDC_ISSUER_VAR, "not a URL"))?;
    Ok(Some(OidcConfig {
        issuer,
        client_id: ClientId::new(client_id),
        client_secret: ClientSecret::new(client_secret),
    }))
}

/// How a domain is written in a list: no spaces, no leading `@`, lowercase.
pub(crate) fn normalize_domain(raw: &str) -> String {
    raw.trim().trim_start_matches('@').to_lowercase()
}

/// An entry that is not a valid domain is kept, not dropped: it matches no
/// address, and dropping it could empty the list, which means "any domain".
fn parse_domains(raw: Option<&str>) -> Vec<String> {
    raw.unwrap_or_default()
        .split(',')
        .map(normalize_domain)
        .filter(|domain| !domain.is_empty())
        .collect()
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::*;

    fn config_from(pairs: &[(&'static str, &str)]) -> Result<Config, ConfigError> {
        let vars: HashMap<&'static str, String> = pairs
            .iter()
            .map(|(name, value)| (*name, (*value).to_owned()))
            .collect();
        Config::from_vars(|name| Ok(vars.get(name).cloned()))
    }

    #[test]
    fn defaults_need_no_variables() {
        let config = config_from(&[]).unwrap();
        assert!(config.bind_addr.ip().is_loopback());
        assert_eq!(config.public_origin(), "http://localhost:8080");
        assert!(config.oidc.is_none());
        assert!(config.allowed_email_domains.is_empty());
        assert_eq!(config.max_concurrent_queries, DEFAULT_MAX_QUERIES);
    }

    const KEY: &str = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

    #[test]
    fn the_secret_key_is_optional_but_must_be_well_formed() {
        assert!(config_from(&[]).unwrap().secret_key.is_none());
        assert!(
            config_from(&[(SECRET_KEY_VAR, KEY)])
                .unwrap()
                .secret_key
                .is_some()
        );
        for raw in [
            "short",
            &KEY[1..],
            &format!("{KEY}0"),
            &KEY.replace('0', "z"),
        ] {
            let err = config_from(&[(SECRET_KEY_VAR, raw)]).unwrap_err();
            assert!(matches!(err, ConfigError::Invalid { name, .. } if name == SECRET_KEY_VAR));
            // The message names the variable and never what was typed.
            assert!(err.to_string().contains(SECRET_KEY_VAR));
            assert!(!err.to_string().contains(raw), "{raw}");
        }
    }

    #[test]
    fn mail_is_off_without_a_url_and_the_offset_defaults_to_utc() {
        let config = config_from(&[]).unwrap();
        assert!(config.mail.is_none());
        assert_eq!(config.utc_offset.label(), "+00:00");
    }

    #[test]
    fn the_mail_variables_make_one_group() {
        let config = config_from(&[
            (SMTP_URL_VAR, "smtps://mail.example.com"),
            (SMTP_USER_VAR, "reports"),
            (SMTP_PASSWORD_VAR, "pa55-marker"),
            (FROM_VAR, "reports@example.com"),
            (UTC_OFFSET_VAR, "+03:00"),
        ])
        .unwrap();
        assert_eq!(config.utc_offset.label(), "+03:00");
        let mail = config.mail.as_ref().unwrap();
        assert_eq!(mail.host, "mail.example.com");
        assert!(!format!("{config:?}").contains("pa55-marker"));

        // The sender is required once there is a URL.
        let err = config_from(&[(SMTP_URL_VAR, "smtps://mail.example.com")]).unwrap_err();
        assert!(err.to_string().contains(FROM_VAR), "{err}");
        let err = config_from(&[(UTC_OFFSET_VAR, "3")]).unwrap_err();
        assert!(matches!(err, ConfigError::Invalid { name, .. } if name == UTC_OFFSET_VAR));
    }

    #[test]
    fn concurrent_queries_must_be_above_zero() {
        for raw in ["0", "-1", "four"] {
            let err = config_from(&[(MAX_QUERIES_VAR, raw)]).unwrap_err();
            assert!(matches!(err, ConfigError::Invalid { name, .. } if name == MAX_QUERIES_VAR));
        }
        let config = config_from(&[(MAX_QUERIES_VAR, "8")]).unwrap();
        assert_eq!(config.max_concurrent_queries, 8);
    }

    #[test]
    fn rejects_an_address_without_a_port() {
        let err = config_from(&[(BIND_ADDR_VAR, "127.0.0.1")]).unwrap_err();
        assert!(matches!(err, ConfigError::Invalid { name, .. } if name == BIND_ADDR_VAR));
    }

    #[test]
    fn public_url_must_be_a_bare_origin() {
        for raw in [
            "https://bi.example.com/app",
            "ftp://bi.example.com",
            "https://bi.example.com/?a=1",
            "not a url",
        ] {
            assert!(
                config_from(&[(PUBLIC_URL_VAR, raw)]).is_err(),
                "{raw} should be rejected"
            );
        }
        let config = config_from(&[(PUBLIC_URL_VAR, "https://bi.example.com/")]).unwrap();
        assert_eq!(config.public_origin(), "https://bi.example.com");
    }

    #[test]
    fn oidc_needs_both_client_id_and_secret() {
        let err = config_from(&[(OIDC_CLIENT_ID_VAR, "id")]).unwrap_err();
        assert!(matches!(err, ConfigError::Incomplete(..)));

        let config = config_from(&[
            (OIDC_CLIENT_ID_VAR, "id"),
            (OIDC_CLIENT_SECRET_VAR, "s3cret"),
        ])
        .unwrap();
        let oidc = config.oidc.unwrap();
        assert_eq!(oidc.issuer.as_str(), DEFAULT_OIDC_ISSUER);
        assert!(!format!("{oidc:?}").contains("s3cret"));
    }

    #[test]
    fn email_domains_are_normalised() {
        let config = config_from(&[(ALLOWED_DOMAINS_VAR, " X.com, @y.org ,,")]).unwrap();
        assert_eq!(config.allowed_email_domains, ["x.com", "y.org"]);
    }

    #[test]
    fn a_mistyped_domain_stays_in_the_list_instead_of_emptying_it() {
        // Dropped, it would leave an empty list, which lets every domain in.
        let config = config_from(&[(ALLOWED_DOMAINS_VAR, "examplecom, https://x.org")]).unwrap();
        assert_eq!(
            config.allowed_email_domains,
            ["examplecom", "https://x.org"]
        );
        assert_eq!(normalize_domain(" @X.Com "), "x.com");
    }
}
