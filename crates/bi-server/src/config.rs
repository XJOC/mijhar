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
const OIDC_ONLY_VAR: &str = "OIDC_ONLY";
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
pub(crate) const DEFAULT_OIDC_ISSUER: &str = "https://accounts.google.com";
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
    /// Without a provider, the local sign-in form remains available.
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
    pub only: bool,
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
            var(OIDC_ONLY_VAR)?,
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

    pub(crate) fn password_enabled(&self) -> bool {
        !self.oidc.as_ref().is_some_and(|provider| provider.only)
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
    only: Option<String>,
    issuer: Option<String>,
    client_id: Option<String>,
    client_secret: Option<String>,
) -> Result<Option<OidcConfig>, ConfigError> {
    let only = match only.as_deref() {
        None | Some("false") => false,
        Some("true") => true,
        _ => return Err(invalid(OIDC_ONLY_VAR, "expected true or false")),
    };
    if only && cfg!(feature = "dev-login") {
        return Err(invalid(OIDC_ONLY_VAR, "incompatible with dev-login"));
    }
    let (client_id, client_secret) = match (client_id, client_secret) {
        (None, None) if only => return Err(invalid(OIDC_ONLY_VAR, "requires an OIDC client")),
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
        only,
        issuer,
        client_id: ClientId::new(client_id),
        client_secret: ClientSecret::new(client_secret),
    }))
}

/// The settings page and the verified identity must recognize the same issuer.
pub(crate) fn is_google_issuer(issuer: &str) -> bool {
    matches!(
        issuer,
        "https://accounts.google.com" | "https://accounts.google.com/" | "accounts.google.com"
    )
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
mod tests;
