//! `GET /auth/oidc/start` and `GET /auth/oidc/callback`: authorization code
//! flow with PKCE, state and nonce. Both are browser navigations, so failures
//! redirect to the login page with an error code instead of returning JSON.

mod claims;

use std::time::Duration;

use axum::extract::rejection::QueryRejection;
use axum::extract::{Query, State};
use axum::response::Redirect;
use axum_extra::extract::cookie::{Cookie, CookieJar};
use openidconnect::core::{CoreAuthenticationFlow, CoreProviderMetadata};
use openidconnect::url::Url;
use openidconnect::{
    AuthorizationCode, ClaimsVerificationError, CsrfToken, Nonce, PkceCodeChallenge,
    PkceCodeVerifier, RedirectUrl, Scope, TokenResponse, reqwest,
};
use serde::Deserialize;

use self::claims::Client;
use crate::auth::admission::SignInRules;
use crate::auth::flow::{PendingLogin, login_error_target, safe_return_to};
use crate::auth::identity::{Identity, LoginError, check_nonce, check_state, sign_in};
use crate::auth::provider::{CALLBACK_PATH, Provider as SignInProvider};
use crate::auth::{cookie, session};
use crate::config::Config;
use crate::state::AppState;

/// Holds state, nonce and PKCE verifier between the two requests.
const FLOW_COOKIE: &str = "mijhar_oidc";
/// Scoped to the OIDC routes so no other request carries it.
const FLOW_PATH: &str = "/api/v1/auth/oidc";
const FLOW_TTL: Duration = Duration::from_secs(10 * 60);
const HTTP_TIMEOUT: Duration = Duration::from_secs(10);

struct Provider {
    http: reqwest::Client,
    client: Client,
}

#[derive(Debug, Deserialize)]
pub struct StartParams {
    return_to: Option<String>,
}

pub async fn start(
    State(state): State<AppState>,
    jar: CookieJar,
    params: Result<Query<StartParams>, QueryRejection>,
) -> (CookieJar, Redirect) {
    let requested = params.ok().and_then(|Query(params)| params.return_to);
    let return_to = safe_return_to(requested.as_deref());
    match begin(&state, &return_to).await {
        Ok((url, flow)) => (jar.add(flow), Redirect::to(url.as_str())),
        Err(err) => failure(jar, &err, Some(&return_to)),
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
    // The path is kept apart so a failure can still hand it to the login page.
    let (checks, return_to) = jar
        .get(FLOW_COOKIE)
        .and_then(|flow| PendingLogin::decode(flow.value()))
        .map(|pending| {
            let checks = FlowChecks {
                state: pending.state,
                nonce: pending.nonce,
                verifier: pending.verifier,
            };
            (checks, pending.return_to)
        })
        .unzip();
    // Single use: the flow cookie goes whether the sign-in succeeds or not.
    let jar = jar.add(cookie::removal(FLOW_COOKIE, FLOW_PATH));
    let params = params.map(|Query(params)| params);
    match finish(&state, checks, params).await {
        Ok(session) => {
            let target = safe_return_to(return_to.as_deref());
            (jar.add(session), Redirect::to(&target))
        }
        Err(err) => failure(jar, &err, return_to.as_deref()),
    }
}

/// What the callback checks the provider's answer against.
struct FlowChecks {
    state: String,
    nonce: Nonce,
    verifier: PkceCodeVerifier,
}

async fn begin(state: &AppState, return_to: &str) -> Result<(Url, Cookie<'static>), LoginError> {
    let selected = SignInProvider::load(state).await?;
    let provider = provider(&state.config, &selected).await?;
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
        return_to: return_to.to_owned(),
    };
    let flow = cookie::build(FLOW_COOKIE, pending.encode(), FLOW_PATH, FLOW_TTL)?;
    Ok((url, flow))
}

async fn finish(
    state: &AppState,
    checks: Option<FlowChecks>,
    params: Result<CallbackParams, QueryRejection>,
) -> Result<Cookie<'static>, LoginError> {
    let FlowChecks {
        state: expected,
        nonce,
        verifier,
    } = checks.ok_or(LoginError::InvalidState)?;
    let params = params.map_err(|_| LoginError::Provider)?;
    check_state(&expected, params.state.as_deref())?;
    // No code with a valid state means the user declined at the provider.
    let code = params.code.ok_or(LoginError::Provider)?;
    let selected = SignInProvider::load(state).await?;
    let provider = provider(&state.config, &selected).await?;
    let identity = exchange(&provider, code, nonce, verifier).await?;
    admit_selected(state, &identity, &selected).await
}

/// What follows the provider vouching for an identity: the rules as they are
/// now, then the session. The rules are read here, not at startup, so the
/// settings screen takes effect at the next sign-in.
#[cfg(test)]
pub(crate) async fn admit(
    state: &AppState,
    identity: &Identity,
) -> Result<Cookie<'static>, LoginError> {
    let selected = SignInProvider::load(state).await?;
    admit_selected(state, identity, &selected).await
}

async fn admit_selected(
    state: &AppState,
    identity: &Identity,
    selected: &SignInProvider<'_>,
) -> Result<Cookie<'static>, LoginError> {
    // The network exchange may have overlapped replacing or removing the client.
    let mut confirmations = state.confirmations.lock().await;
    if let SignInProvider::Google(before) = selected
        && !matches!(SignInProvider::load(state).await?, SignInProvider::Google(now) if now == *before)
    {
        return Err(LoginError::Provider);
    }
    let rules = SignInRules::load(&state.pool, &state.config.allowed_email_domains).await?;
    let user = sign_in(&state.pool, identity, &rules).await?;
    let cookie = session::start(&state.pool, user.id).await?;
    if matches!(selected, SignInProvider::Google(_)) && user.role == bi_store::models::Role::Admin {
        confirmations.record(cookie.value(), identity);
    }
    tracing::info!(user_id = user.id, "signed in");
    Ok(cookie)
}

/// Discovery runs on every sign-in rather than once at startup: sign-ins are
/// rare, and a cached key set would break them after the provider rotates
/// its signing keys.
async fn provider(config: &Config, selected: &SignInProvider<'_>) -> Result<Provider, LoginError> {
    let oidc = selected.client(config)?.ok_or(LoginError::NotConfigured)?;
    let http = reqwest::Client::builder()
        // Following redirects here would let a hostile issuer steer requests.
        .redirect(reqwest::redirect::Policy::none())
        .timeout(HTTP_TIMEOUT)
        .build()
        .map_err(|_| provider_error("http client"))?;
    let metadata = CoreProviderMetadata::discover_async(oidc.issuer, &http)
        .await
        .map_err(|_| provider_error("discovery"))?;
    let redirect = config
        .public_url
        .join(CALLBACK_PATH)
        .map(RedirectUrl::from_url)
        .map_err(|_| provider_error("redirect url"))?;
    let client = Client::from_provider_metadata(metadata, oidc.client_id, Some(oidc.client_secret))
        .set_redirect_uri(redirect);
    Ok(Provider { http, client })
}

async fn exchange(
    provider: &Provider,
    code: String,
    nonce: Nonce,
    verifier: PkceCodeVerifier,
) -> Result<Identity, LoginError> {
    let response = provider
        .client
        .exchange_code(AuthorizationCode::new(code))
        .map_err(|_| provider_error("token endpoint"))?
        .set_pkce_verifier(verifier)
        .request_async(&provider.http)
        .await
        .map_err(|_| provider_error("code exchange"))?;
    let id_token = response.id_token().ok_or_else(|| {
        tracing::warn!("token response has no ID token");
        LoginError::Provider
    })?;
    let claims = id_token
        .claims(
            &provider.client.id_token_verifier(),
            |received: Option<&Nonce>| check_nonce(&nonce, received).map_err(|err| err.to_string()),
        )
        .map_err(|err| match err {
            ClaimsVerificationError::InvalidNonce(_) => LoginError::InvalidNonce,
            _ => provider_error("ID token"),
        })?;
    Ok(claims::identity(claims))
}

// Provider errors can contain response data. Record the stage alone.
fn provider_error(step: &'static str) -> LoginError {
    tracing::warn!(step, "OIDC provider step failed");
    LoginError::Provider
}

fn failure(jar: CookieJar, err: &LoginError, return_to: Option<&str>) -> (CookieJar, Redirect) {
    match err {
        LoginError::App(inner) => tracing::error!(error = %inner, "sign-in failed"),
        other => tracing::info!(code = other.code(), "sign-in refused"),
    }
    let target = login_error_target(err.code(), return_to);
    (jar, Redirect::to(&target))
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::{Request, StatusCode, header};

    use super::*;
    use crate::auth::hex;
    use crate::test_support::{self, send};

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
            callback_request("code=c&state=evil", Some("good.n.v.2f")),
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
    async fn a_failed_callback_keeps_the_saved_return_to() {
        let (_dir, state) = test_support::state().await.unwrap();
        let flow = format!("good.n.v.{}", hex::encode(b"/dashboards/3?from=2026-01-01"));
        let sent = send(&state, callback_request("code=c&state=evil", Some(&flow)))
            .await
            .unwrap();
        assert_eq!(
            sent.location.as_deref(),
            Some("/login?error=oidc_invalid_state&return_to=%2Fdashboards%2F3%3Ffrom%3D2026-01-01")
        );
        assert_flow_cookie_removed(&sent.set_cookies);
    }

    #[tokio::test]
    async fn a_failed_callback_drops_a_tampered_return_to() {
        let (_dir, state) = test_support::state().await.unwrap();
        let flow = format!("good.n.v.{}", hex::encode(b"//evil.example.com"));
        let sent = send(&state, callback_request("code=c&state=evil", Some(&flow)))
            .await
            .unwrap();
        assert_eq!(
            sent.location.as_deref(),
            Some("/login?error=oidc_invalid_state")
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

    #[tokio::test]
    async fn a_failed_start_keeps_the_requested_return_to() {
        let (_dir, state) = test_support::state().await.unwrap();
        for (return_to, location) in [
            (
                "%2Fdashboards%2F3%3Fa%3D1",
                "/login?error=oidc_not_configured&return_to=%2Fdashboards%2F3%3Fa%3D1",
            ),
            ("%2F%2Fevil.example.com", "/login?error=oidc_not_configured"),
            ("%2F", "/login?error=oidc_not_configured"),
        ] {
            let request = Request::builder()
                .uri(format!("/api/v1/auth/oidc/start?return_to={return_to}"))
                .body(Body::empty())
                .unwrap();
            let sent = send(&state, request).await.unwrap();
            assert_eq!(sent.location.as_deref(), Some(location), "{return_to}");
        }
    }
}
