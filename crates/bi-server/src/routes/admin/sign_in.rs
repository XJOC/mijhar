//! `/admin/sign-in`: the domains whose people may sign in with the identity
//! provider, and whether a first sign-in makes the account. The screen is the
//! source; a list in `ALLOWED_EMAIL_DOMAINS` wins and is shown, not changed.

pub(super) mod google;

use std::collections::BTreeSet;

use axum::Json;
use axum::extract::State;
use axum_extra::extract::cookie::CookieJar;
use bi_store::models::User;
use bi_store::repos::settings::{self, SignInSettings};
use serde::{Deserialize, Serialize};

use crate::auth::provider::{CALLBACK_PATH, Confirmations, Provider};
use crate::auth::{AdminUser, SignInRules};
use crate::config::normalize_domain;
use crate::error::AppError;
use crate::routes::input::JsonBody;
use crate::state::AppState;

const MAX_DOMAINS: usize = 50;
/// The longest name a domain has, and its longest part.
const MAX_NAME_LEN: usize = 253;
const MAX_LABEL_LEN: usize = 63;

#[derive(Debug, Serialize)]
pub struct SignInBody {
    auto_create: bool,
    /// The list in force: the environment's when it is set, else the saved one.
    domains: Vec<String>,
    domains_from_env: bool,
    oidc_configured: bool,
    oidc_google: bool,
    password_enabled: bool,
    provider_from_env: bool,
    google_verified: bool,
    has_password: bool,
    callback_url: String,
}

fn body(
    state: &AppState,
    rules: SignInRules,
    provider: &Provider<'_>,
    confirmations: &Confirmations,
    jar: &CookieJar,
    me: &User,
) -> SignInBody {
    SignInBody {
        google_verified: confirmations.verified(jar, &rules.domains),
        auto_create: rules.auto_create,
        domains: rules.domains,
        domains_from_env: rules.from_env,
        oidc_configured: provider.configured(),
        oidc_google: provider.google(),
        password_enabled: provider.password_enabled(),
        provider_from_env: matches!(provider, Provider::Server(_)),
        has_password: me.password_hash.is_some(),
        callback_url: format!("{}{CALLBACK_PATH}", state.config.public_origin()),
    }
}

pub async fn get(
    AdminUser(me): AdminUser,
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<Json<SignInBody>, AppError> {
    let confirmations = state.confirmations.lock().await;
    let provider = Provider::load(&state).await?;
    let rules = SignInRules::load(&state.pool, &state.config.allowed_email_domains).await?;
    Ok(Json(body(
        &state,
        rules,
        &provider,
        &confirmations,
        &jar,
        &me,
    )))
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SignInUpdate {
    auto_create: bool,
    domains: Vec<String>,
}

pub async fn update(
    AdminUser(me): AdminUser,
    State(state): State<AppState>,
    jar: CookieJar,
    JsonBody(input): JsonBody<SignInUpdate>,
) -> Result<Json<SignInBody>, AppError> {
    let domains = clean(&input.domains)?;
    let confirmations = state.confirmations.lock().await;
    let provider = Provider::load(&state).await?;
    let env = &state.config.allowed_email_domains;
    let existing = settings::sign_in(&state.pool).await?;
    if env.is_empty()
        && domains != existing.domains
        && matches!(&provider, Provider::Google(saved) if saved.only)
        && !confirmations.verified(&jar, &domains)
    {
        return Err(AppError::GoogleSignInRequired);
    }
    // With the environment's list in force the screen's is left as it was.
    let kept = if env.is_empty() {
        domains
    } else {
        existing.domains
    };
    let saved = SignInSettings {
        domains: kept,
        auto_create: input.auto_create,
    };
    let rules = SignInRules::new(env, saved.clone());
    // The same rule the sign-in re-checks, refused here so the admin hears it.
    if rules.auto_create && rules.domains.is_empty() {
        return Err(AppError::AutoCreateNeedsDomains);
    }
    settings::set_sign_in(&state.pool, &saved).await?;
    tracing::info!(
        user_id = me.id,
        auto_create = rules.auto_create,
        domains = ?rules.domains,
        "sign-in settings changed"
    );
    Ok(Json(body(
        &state,
        rules,
        &provider,
        &confirmations,
        &jar,
        &me,
    )))
}

/// The domains as stored: each trimmed and lowercase, sorted, once. One that is
/// not a dotted ASCII name is `InvalidInput`, and so are more than 50.
fn clean(raw: &[String]) -> Result<Vec<String>, AppError> {
    if raw.len() > MAX_DOMAINS {
        return Err(AppError::InvalidInput);
    }
    let mut domains = BTreeSet::new();
    for entry in raw {
        let domain = normalize_domain(entry);
        if !is_domain(&domain) {
            return Err(AppError::InvalidInput);
        }
        domains.insert(domain);
    }
    Ok(domains.into_iter().collect())
}

/// At least two parts of letters, digits and inner hyphens. A name with other
/// characters (a scheme, a path, a `*`, an `@`, a space, a non-ASCII letter)
/// would match no address, and must not read as a list that does.
fn is_domain(name: &str) -> bool {
    name.len() <= MAX_NAME_LEN && name.split('.').count() >= 2 && name.split('.').all(is_label)
}

fn is_label(label: &str) -> bool {
    (1..=MAX_LABEL_LEN).contains(&label.len())
        && !label.starts_with('-')
        && !label.ends_with('-')
        && label
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}
