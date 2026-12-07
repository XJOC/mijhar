//! `GET /auth/oidc/start` and `GET /auth/oidc/callback`: authorization code
//! flow with PKCE, state and nonce. Both are browser navigations, so failures
//! redirect to the login page with an error code instead of returning JSON.

use std::time::Duration;

use axum::extract::rejection::QueryRejection;
use axum::extract::{Query, State};
use axum::response::Redirect;
use axum_extra::extract::cookie::{Cookie, CookieJar};
use openidconnect::core::{CoreAuthenticationFlow, CoreClient, CoreProviderMetadata};
use openidconnect::url::Url;
use openidconnect::{
    AuthorizationCode, ClaimsVerificationError, CsrfToken, EndpointMaybeSet, EndpointNotSet,
    EndpointSet, Nonce, PkceCodeChallenge, PkceCodeVerifier, RedirectUrl, Scope, TokenResponse,
    reqwest,
};
use serde::Deserialize;

use crate::auth::identity::{
    Identity, LoginError, check_identity, check_nonce, check_state, resolve_user,
};
use crate::auth::{cookie, session};
use crate::config::Config;
use crate::state::AppState;

/// Holds state, nonce and PKCE verifier between the two requests.
const FLOW_COOKIE: &str = "mijhar_oidc";
/// Scoped to the OIDC routes so no other request carries it.
const FLOW_PATH: &str = "/api/v1/auth/oidc";
const FLOW_TTL: Duration = Duration::from_secs(10 * 60);
const CALLBACK_PATH: &str = "/api/v1/auth/oidc/callback";
const HTTP_TIMEOUT: Duration = Duration::from_secs(10);

type Client = CoreClient<
    EndpointSet,
    EndpointNotSet,
    EndpointNotSet,
    EndpointNotSet,
    EndpointMaybeSet,
    EndpointMaybeSet,
>;

struct Provider {
    http: reqwest::Client,
    client: Client,
}

pub async fn start(State(state): State<AppState>, jar: CookieJar) -> (CookieJar, Redirect) {
    match begin(&state.config).await {
        Ok((url, flow)) => (jar.add(flow), Redirect::to(url.as_str())),
        Err(err) => failure(jar, &err),
    }
}

#[derive(Debug, Deserialize)]
pub struct CallbackParams {
    code: Option<String>,
    state: Option<String>,
}

pub async fn callback(
    State(state): State<AppState>,
    jar: CookieJar,
    params: Result<Query<CallbackParams>, QueryRejection>,
) -> (CookieJar, Redirect) {
    let pending = jar
        .get(FLOW_COOKIE)
        .and_then(|flow| PendingLogin::decode(flow.value()));
    // Single use: the flow cookie goes whether the sign-in succeeds or not.
    let jar = jar.add(cookie::removal(FLOW_COOKIE, FLOW_PATH));
    let params = params.map(|Query(params)| params);
    match finish(&state, pending, params).await {
        Ok(session) => (jar.add(session), Redirect::to("/")),
        Err(err) => failure(jar, &err),
    }
}

async fn begin(config: &Config) -> Result<(Url, Cookie<'static>), LoginError> {
    let provider = provider(config).await?;
    let (challenge, verifier) = PkceCodeChallenge::new_random_sha256();
    let (url, state, nonce) = provider
        .client
        .authorize_url(
            CoreAuthenticationFlow::AuthorizationCode,
            CsrfToken::new_random,
            Nonce::new_random,
        )
        .add_scope(Scope::new("email".to_owned()))
        .add_scope(Scope::new("profile".to_owned()))
        .set_pkce_challenge(challenge)
        .url();
    let pending = PendingLogin {
        state: state.secret().to_owned(),
        nonce,
        verifier,
    };
    let flow = cookie::build(FLOW_COOKIE, pending.encode(), FLOW_PATH, FLOW_TTL)?;
    Ok((url, flow))
}

async fn finish(
    state: &AppState,
    pending: Option<PendingLogin>,
    params: Result<CallbackParams, QueryRejection>,
) -> Result<Cookie<'static>, LoginError> {
    let pending = pending.ok_or(LoginError::InvalidState)?;
    let params = params.map_err(|_| LoginError::Provider)?;
    check_state(&pending.state, params.state.as_deref())?;
    // No code with a valid state means the user declined at the provider.
    let code = params.code.ok_or(LoginError::Provider)?;
    let provider = provider(&state.config).await?;
    let identity = exchange(&provider, code, pending).await?;
    let email = check_identity(&identity, &state.config.allowed_email_domains)?;
    let user = resolve_user(&state.pool, &identity, email).await?;
    tracing::info!(user_id = user.id, "signed in");
    Ok(session::start(&state.pool, user.id).await?)
}

/// Discovery runs on every sign-in rather than once at startup: sign-ins are
/// rare, and a cached key set would break them after the provider rotates
/// its signing keys.
async fn provider(config: &Config) -> Result<Provider, LoginError> {
    let oidc = config.oidc.as_ref().ok_or(LoginError::NotConfigured)?;
    let http = reqwest::Client::builder()
        // Following redirects here would let a hostile issuer steer requests.
        .redirect(reqwest::redirect::Policy::none())
        .timeout(HTTP_TIMEOUT)
        .build()
        .map_err(|err| provider_error("http client", &err))?;
    let metadata = CoreProviderMetadata::discover_async(oidc.issuer.clone(), &http)
        .await
        .map_err(|err| provider_error("discovery", &err))?;
    let redirect = config
        .public_url
        .join(CALLBACK_PATH)
        .map(RedirectUrl::from_url)
        .map_err(|err| provider_error("redirect url", &err))?;
    let client = CoreClient::from_provider_metadata(
        metadata,
        oidc.client_id.clone(),
        Some(oidc.client_secret.clone()),
    )
    .set_redirect_uri(redirect);
    Ok(Provider { http, client })
}

async fn exchange(
    provider: &Provider,
    code: String,
    pending: PendingLogin,
) -> Result<Identity, LoginError> {
    let response = provider
        .client
        .exchange_code(AuthorizationCode::new(code))
        .map_err(|err| provider_error("token endpoint", &err))?
        .set_pkce_verifier(pending.verifier)
        .request_async(&provider.http)
        .await
        .map_err(|err| provider_error("code exchange", &err))?;
    let id_token = response.id_token().ok_or_else(|| {
        tracing::warn!("token response has no ID token");
        LoginError::Provider
    })?;
    let verifier = provider.client.id_token_verifier();
    let nonce = pending.nonce;
    let claims = id_token
        .claims(&verifier, |received: Option<&Nonce>| {
            check_nonce(&nonce, received).map_err(|err| err.to_string())
        })
        .map_err(|err| match err {
            ClaimsVerificationError::InvalidNonce(_) => LoginError::InvalidNonce,
            other => provider_error("ID token", &other),
        })?;
    Ok(Identity {
        issuer: claims.issuer().to_string(),
        subject: claims.subject().to_string(),
        email: claims.email().map(|email| email.to_string()),
        email_verified: claims.email_verified(),
    })
}

/// Logs only the error's own message: no token, code or secret reaches it.
fn provider_error(step: &'static str, err: &dyn std::error::Error) -> LoginError {
    tracing::warn!(step, error = %err, "OIDC provider step failed");
    LoginError::Provider
}

fn failure(jar: CookieJar, err: &LoginError) -> (CookieJar, Redirect) {
    match err {
        LoginError::App(inner) => tracing::error!(error = %inner, "sign-in failed"),
        other => tracing::info!(code = other.code(), "sign-in refused"),
    }
    let target = format!("/login?error={}", err.code());
    (jar, Redirect::to(&target))
}

/// What the callback must check against. All three values are base64url,
/// which never contains `.`, so the cookie joins them with it.
struct PendingLogin {
    state: String,
    nonce: Nonce,
    verifier: PkceCodeVerifier,
}

impl PendingLogin {
    fn encode(&self) -> String {
        format!(
            "{}.{}.{}",
            self.state,
            self.nonce.secret(),
            self.verifier.secret()
        )
    }

    fn decode(raw: &str) -> Option<Self> {
        let mut parts = raw.split('.');
        let (Some(state), Some(nonce), Some(verifier), None) =
            (parts.next(), parts.next(), parts.next(), parts.next())
        else {
            return None;
        };
        if [state, nonce, verifier].iter().any(|part| part.is_empty()) {
            return None;
        }
        Some(Self {
            state: state.to_owned(),
            nonce: Nonce::new(nonce.to_owned()),
            verifier: PkceCodeVerifier::new(verifier.to_owned()),
        })
    }
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::{Request, StatusCode, header};

    use super::*;
    use crate::test_support::{self, send};

    #[test]
    fn pending_login_survives_the_cookie() {
        let pending = PendingLogin {
            state: "st".to_owned(),
            nonce: Nonce::new("no".to_owned()),
            verifier: PkceCodeVerifier::new("ve".to_owned()),
        };
        let decoded = PendingLogin::decode(&pending.encode()).unwrap();
        assert_eq!(decoded.state, "st");
        assert_eq!(decoded.nonce.secret(), "no");
        assert_eq!(decoded.verifier.secret(), "ve");
    }

    #[test]
    fn malformed_flow_cookie_is_ignored() {
        for raw in ["", "a.b", "a.b.c.d", "a..c"] {
            assert!(PendingLogin::decode(raw).is_none(), "{raw}");
        }
    }

    fn callback_request(query: &str, flow: Option<&str>) -> Request<Body> {
        let mut request = Request::builder().uri(format!("/api/v1/auth/oidc/callback?{query}"));
        if let Some(flow) = flow {
            request = request.header(header::COOKIE, format!("{FLOW_COOKIE}={flow}"));
        }
        request.body(Body::empty()).unwrap()
    }

    fn assert_flow_cookie_removed(set_cookies: &[String]) {
        assert!(
            set_cookies.iter().any(|c| c.starts_with("mijhar_oidc=;")
                && c.contains("Max-Age=0")
                && c.contains("Path=/api/v1/auth/oidc")),
            "{set_cookies:?}"
        );
    }

    #[tokio::test]
    async fn callback_with_wrong_state_redirects_and_clears_the_flow() {
        let (_dir, state) = test_support::state().await.unwrap();
        let sent = send(
            &state,
            callback_request("code=c&state=evil", Some("good.n.v")),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::SEE_OTHER);
        assert_eq!(
            sent.location.as_deref(),
            Some("/login?error=oidc_invalid_state")
        );
        assert_flow_cookie_removed(&sent.set_cookies);
        assert!(
            !sent
                .set_cookies
                .iter()
                .any(|c| c.starts_with("mijhar_session="))
        );
    }

    #[tokio::test]
    async fn callback_without_a_pending_flow_is_rejected() {
        let (_dir, state) = test_support::state().await.unwrap();
        let sent = send(&state, callback_request("code=c&state=s", None))
            .await
            .unwrap();
        assert_eq!(
            sent.location.as_deref(),
            Some("/login?error=oidc_invalid_state")
        );
        assert_flow_cookie_removed(&sent.set_cookies);
    }

    #[tokio::test]
    async fn start_without_oidc_configured_says_so() {
        let (_dir, state) = test_support::state().await.unwrap();
        let request = Request::builder()
            .uri("/api/v1/auth/oidc/start")
            .body(Body::empty())
            .unwrap();
        let sent = send(&state, request).await.unwrap();
        assert_eq!(
            sent.location.as_deref(),
            Some("/login?error=oidc_not_configured")
        );
        assert!(sent.set_cookies.is_empty());
    }
}
