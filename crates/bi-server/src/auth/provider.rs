//! The effective provider is resolved on every sign-in. Only an OIDC exchange
//! needs the cleartext client, so local recovery still works with a lost key.
use super::identity::{Identity, domains_allowed};
use super::session::{current_stored_id, stored_id};
use axum_extra::extract::cookie::CookieJar;
use std::collections::VecDeque;
use std::time::{Duration, Instant};

use bi_store::repos::settings::{self, GoogleSettings};
use openidconnect::{ClientId, ClientSecret, IssuerUrl};
use serde::{Deserialize, Serialize};

use crate::config::{Config, DEFAULT_OIDC_ISSUER, OidcConfig, is_google_issuer};
use crate::error::AppError;
use crate::state::AppState;

pub(crate) const CALLBACK_PATH: &str = "/api/v1/auth/oidc/callback";

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Client {
    client_id: String,
    client_secret: String,
}

pub(crate) fn connect(
    config: &Config,
    client_id: String,
    client_secret: String,
) -> Result<GoogleSettings, AppError> {
    let valid =
        |s: &str| !s.is_empty() && s.len() <= 512 && s.bytes().all(|b| b.is_ascii_graphic());
    if !valid(&client_id) || !valid(&client_secret) {
        return Err(AppError::InvalidInput);
    }
    let key = config
        .secret_key
        .as_ref()
        .ok_or(AppError::SecretKeyMissing)?;
    let text = serde_json::to_string(&Client {
        client_id,
        client_secret,
    })
    .map_err(|_| AppError::Internal("could not encode Google client"))?;
    let sealed_client = key
        .seal_google(&text)
        .map_err(|_| AppError::Internal("could not save Google client"))?;
    Ok(GoogleSettings {
        sealed_client,
        only: false,
    })
}

pub(crate) enum Provider<'a> {
    Server(&'a Config),
    Google(GoogleSettings),
    None,
}

impl<'a> Provider<'a> {
    pub(crate) async fn load(state: &'a AppState) -> Result<Self, AppError> {
        if state.config.oidc.is_some() {
            return Ok(Self::Server(&state.config));
        }
        Ok(settings::google(&state.pool)
            .await?
            .map_or(Self::None, Self::Google))
    }

    pub(crate) fn configured(&self) -> bool {
        !matches!(self, Self::None)
    }

    pub(crate) fn google(&self) -> bool {
        match self {
            Self::Google(_) => true,
            Self::Server(config) => config
                .oidc
                .as_ref()
                .is_some_and(|oidc| is_google_issuer(oidc.issuer.as_str())),
            Self::None => false,
        }
    }

    pub(crate) fn password_enabled(&self) -> bool {
        match self {
            Self::Google(saved) => !saved.only,
            Self::Server(config) => config.password_enabled(),
            Self::None => true,
        }
    }

    pub(super) fn client(&self, config: &Config) -> Result<Option<OidcConfig>, AppError> {
        let saved = match self {
            Self::Server(server) => return Ok(server.oidc.clone()),
            Self::None => return Ok(None),
            Self::Google(saved) => saved,
        };
        let key = config
            .secret_key
            .as_ref()
            .ok_or(AppError::SecretKeyMissing)?;
        let text = key
            .open_google(&saved.sealed_client)
            .map_err(|_| AppError::SecretKeyMismatch)?;
        let client: Client =
            serde_json::from_str(&text).map_err(|_| AppError::SecretKeyMismatch)?;
        Ok(Some(OidcConfig {
            only: saved.only,
            issuer: IssuerUrl::new(DEFAULT_OIDC_ISSUER.to_owned())
                .map_err(|_| AppError::Internal("invalid Google issuer"))?,
            client_id: ClientId::new(client.client_id),
            client_secret: ClientSecret::new(client.client_secret),
        }))
    }
}

const CONFIRMATION_LIMIT: usize = 32;
const CONFIRMATION_TTL: Duration = Duration::from_secs(600);

/// A link on the user account does not prove this login used the current client.
struct Confirmation {
    session: String,
    email_domain: Option<String>,
    hosted_domain: Option<String>,
    time: Instant,
}

#[derive(Default)]
pub(crate) struct Confirmations(VecDeque<Confirmation>);

impl Confirmations {
    pub(super) fn record(&mut self, session: &str, identity: &Identity) {
        if !is_google_issuer(&identity.issuer) {
            return;
        }
        if self.0.len() >= CONFIRMATION_LIMIT {
            self.0.pop_front();
        }
        self.0.push_back(Confirmation {
            session: stored_id(session),
            email_domain: identity
                .email
                .as_deref()
                .and_then(|mail| mail.rsplit_once('@'))
                .map(|(_, domain)| domain.to_owned()),
            hosted_domain: identity.workspace_domain().map(str::to_owned),
            time: Instant::now(),
        });
    }

    pub(crate) fn verified(&self, jar: &CookieJar, domains: &[String]) -> bool {
        let Some(session) = current_stored_id(jar) else {
            return false;
        };
        self.0.iter().any(|proof| {
            proof.session == session
                && proof.time.elapsed() < CONFIRMATION_TTL
                && domains_allowed(
                    domains,
                    proof.email_domain.as_deref(),
                    proof.hosted_domain.as_deref(),
                    true,
                )
        })
    }

    pub(crate) fn clear(&mut self) {
        self.0.clear();
    }
}

#[cfg(test)]
mod tests;
