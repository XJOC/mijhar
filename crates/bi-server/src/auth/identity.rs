//! What the OIDC callback checks once the provider has answered, kept apart
//! from the HTTP exchange so every rule is testable with plain values.

use bi_store::StoreError;
use bi_store::models::User;
use bi_store::repos::users;
use openidconnect::{Nonce, NonceVerifier};
use sqlx::SqlitePool;

use super::admission::SignInRules;
use super::password::is_email;
use crate::config::is_google_issuer;
use crate::error::AppError;

/// A name from the provider, kept to what a row of the people list can hold.
const NAME_CHARS: usize = 100;
/// The longest address there is (RFC 5321), so a longer one is not one.
const EMAIL_MAX_LEN: usize = 254;

/// Why a sign-in failed. The code goes to the login page in the redirect,
/// which looks it up as `errors.<code>`.
#[derive(Debug, thiserror::Error)]
pub enum LoginError {
    #[error("OIDC is not configured")]
    NotConfigured,
    #[error("state does not match the pending sign-in")]
    InvalidState,
    #[error("nonce does not match the pending sign-in")]
    InvalidNonce,
    #[error("the identity provider exchange failed")]
    Provider,
    #[error("the provider did not verify the email")]
    EmailNotVerified,
    #[error("email domain is not allowed")]
    DomainNotAllowed,
    #[error("no active user with this email")]
    UserNotAllowed,
    #[error("the email is linked to another identity")]
    AccountLinkedElsewhere,
    #[error(transparent)]
    App(#[from] AppError),
}

impl LoginError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::NotConfigured => "oidc_not_configured",
            Self::InvalidState => "oidc_invalid_state",
            Self::InvalidNonce => "oidc_invalid_nonce",
            Self::Provider => "oidc_failed",
            Self::EmailNotVerified => "email_not_verified",
            Self::DomainNotAllowed => "email_domain_not_allowed",
            Self::UserNotAllowed => "user_not_allowed",
            Self::AccountLinkedElsewhere => "account_linked_elsewhere",
            Self::App(_) => "internal",
        }
    }
}

impl From<StoreError> for LoginError {
    fn from(err: StoreError) -> Self {
        Self::App(AppError::Store(err))
    }
}

/// The claims the sign-in rules need, taken from a verified ID token.
#[derive(Debug, Clone)]
pub struct Identity {
    pub issuer: String,
    pub subject: String,
    pub email: Option<String>,
    pub email_verified: Option<bool>,
    pub hosted_domain: Option<String>,
    pub name: Option<String>,
}

/// Every rule in order: the identity, then the account, then the name.
pub async fn sign_in(
    pool: &SqlitePool,
    identity: &Identity,
    rules: &SignInRules,
) -> Result<User, LoginError> {
    let email = check_identity(identity, &rules.domains)?;
    let user = resolve_user(pool, identity, email, rules).await?;
    refresh_name(pool, user, identity.name.as_deref()).await
}

pub fn check_state(expected: &str, received: Option<&str>) -> Result<(), LoginError> {
    if received == Some(expected) {
        Ok(())
    } else {
        Err(LoginError::InvalidState)
    }
}

/// Delegates to the library's comparison, which is constant-time. A token
/// without a nonce fails too.
pub fn check_nonce(expected: &Nonce, received: Option<&Nonce>) -> Result<(), LoginError> {
    expected
        .verify(received)
        .map_err(|_| LoginError::InvalidNonce)
}

impl Identity {
    pub(super) fn workspace_domain(&self) -> Option<&str> {
        self.hosted_domain.as_deref().filter(|domain| {
            !domain.is_empty() && domain.is_ascii() && !domain.contains(char::is_whitespace)
        })
    }

    // An external mailbox may have changed owner since Google verified it.
    fn can_link_by_email(&self, email: &str) -> bool {
        !is_google_issuer(&self.issuer)
            || self.workspace_domain().is_some()
            || email
                .rsplit_once('@')
                .is_some_and(|(_, domain)| domain.eq_ignore_ascii_case("gmail.com"))
    }
}

/// A Workspace domain and a mail alias can differ. Both must be approved.
fn check_identity<'a>(
    identity: &'a Identity,
    allowed_domains: &[String],
) -> Result<&'a str, LoginError> {
    if identity.email_verified != Some(true) {
        return Err(LoginError::EmailNotVerified);
    }
    let email = identity
        .email
        .as_deref()
        .ok_or(LoginError::EmailNotVerified)?;
    let domain = email.rsplit_once('@').map(|(_, domain)| domain);
    if !domains_allowed(
        allowed_domains,
        domain,
        identity.workspace_domain(),
        is_google_issuer(&identity.issuer),
    ) {
        return Err(LoginError::DomainNotAllowed);
    }
    Ok(email)
}

pub(super) fn domains_allowed(
    allowed_domains: &[String],
    email_domain: Option<&str>,
    hosted: Option<&str>,
    google: bool,
) -> bool {
    if allowed_domains.is_empty() {
        return true;
    }
    let allowed = |domain: &str| {
        domain.is_ascii()
            && allowed_domains
                .iter()
                .any(|d| d.eq_ignore_ascii_case(domain))
    };
    email_domain.is_some_and(allowed) && (!google || hosted.is_some_and(allowed))
}

/// The account-linking rules of section 7, item 10:
/// 1. A known `(issuer, sub)` finds its user, whatever the email is now.
/// 2. Otherwise the identity is linked to the active user with this email,
///    if that user is not linked yet.
/// 3. A user already linked to another identity is refused; only an admin
///    can relink it.
///
/// A person who has no account takes a fourth path when the rules allow it
/// (`create_account`); nothing else makes one.
async fn resolve_user(
    pool: &SqlitePool,
    identity: &Identity,
    email: &str,
    rules: &SignInRules,
) -> Result<User, LoginError> {
    if let Some(user) = known_user(pool, identity, email).await? {
        return Ok(user);
    }
    create_account(pool, identity, email, rules).await
}

/// The person's account, linked to this identity now if it was not yet; `None`
/// when nobody has this email. A deactivated person is refused here, so no path
/// below can make a second account for them or turn theirs on.
async fn known_user(
    pool: &SqlitePool,
    identity: &Identity,
    email: &str,
) -> Result<Option<User>, LoginError> {
    if let Some(user) = users::find_by_oidc(pool, &identity.issuer, &identity.subject).await? {
        return active(user).map(Some);
    }
    if !identity.can_link_by_email(email) {
        return Err(LoginError::UserNotAllowed);
    }
    let Some(user) = users::find_by_email(pool, email).await? else {
        return Ok(None);
    };
    let user = active(user)?;
    // Another sign-in of this same identity linked or made the row between our
    // two reads: it is this person's account, not another's.
    if user.oidc_issuer.as_deref() == Some(&identity.issuer)
        && user.oidc_sub.as_deref() == Some(&identity.subject)
    {
        return Ok(Some(user));
    }
    if user.oidc_sub.is_some() {
        return Err(LoginError::AccountLinkedElsewhere);
    }
    match users::link_oidc(pool, user.id, &identity.issuer, &identity.subject).await {
        Ok(user) => Ok(Some(user)),
        // Another sign-in linked the row between our read and this write.
        Err(StoreError::Conflict) => Err(LoginError::AccountLinkedElsewhere),
        Err(err) => Err(err.into()),
    }
}

/// Makes the account of a person nobody added, when the rules say so. Every
/// refusal is `UserNotAllowed`, as when nothing was set up, so a visitor does
/// not learn which condition failed; the log says.
async fn create_account(
    pool: &SqlitePool,
    identity: &Identity,
    email: &str,
    rules: &SignInRules,
) -> Result<User, LoginError> {
    if !rules.may_create() || !is_plain_address(email) {
        return Err(LoginError::UserNotAllowed);
    }
    // While no user exists the setup page is open. An account made here would
    // close it and leave the install without an admin.
    if users::is_empty(pool).await? {
        tracing::warn!("no account made at sign-in: the server has no admin yet");
        return Err(LoginError::UserNotAllowed);
    }
    let name = clean_name(identity.name.as_deref()).unwrap_or_else(|| start_of(email));
    let made =
        users::create_from_sign_in(pool, email, &name, &identity.issuer, &identity.subject).await;
    match made {
        Ok(Some(user)) => {
            tracing::info!(user_id = user.id, "account made by the first sign-in");
            Ok(user)
        }
        Ok(None) => {
            tracing::warn!(
                "no account made at sign-in: the role every new person takes grants access"
            );
            Err(LoginError::UserNotAllowed)
        }
        // The same person signed in a moment ago from another tab and made
        // the account: it is theirs now, or it belongs to another identity.
        Err(StoreError::Conflict) => known_user(pool, identity, email)
            .await?
            .ok_or(LoginError::UserNotAllowed),
        Err(err) => Err(err.into()),
    }
}

/// `local@domain` in plain ASCII, with no space and no second `@`, in the length
/// an address has. A letter outside ASCII could lowercase into one inside it
/// and match another person's account, so no account is made for it.
fn is_plain_address(email: &str) -> bool {
    is_email(email) && email.is_ascii() && email.len() <= EMAIL_MAX_LEN
}

/// The part before the `@`, for a person whose provider sends no name.
fn start_of(email: &str) -> String {
    let local = email.split('@').next().unwrap_or_default();
    local.chars().take(NAME_CHARS).collect()
}

/// A name the provider sent, without control or direction characters, trimmed
/// and cut; `None` when nothing is left. The person chooses their own name at
/// the provider, and it lands in the people list and in mail headers, where a
/// line break would split a header and an override would reorder what an
/// admin reads.
fn clean_name(name: Option<&str>) -> Option<String> {
    let kept: String = name?
        .chars()
        .filter(|c| !c.is_control() && !is_direction_mark(*c))
        .collect();
    let name = kept.trim();
    (!name.is_empty()).then(|| name.chars().take(NAME_CHARS).collect())
}

/// The invisible marks that change the order text is shown in: the left and
/// right marks, the embeddings and overrides, and the isolates.
fn is_direction_mark(c: char) -> bool {
    matches!(c, '\u{200e}' | '\u{200f}' | '\u{061c}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
}

/// The provider owns the display name, so each sign-in copies it over when
/// it changed. A missing or empty claim keeps the stored name.
async fn refresh_name(
    pool: &SqlitePool,
    user: User,
    name: Option<&str>,
) -> Result<User, LoginError> {
    match clean_name(name) {
        Some(name) if name != user.name => Ok(users::update_name(pool, user.id, &name).await?),
        _ => Ok(user),
    }
}

fn active(user: User) -> Result<User, LoginError> {
    if user.is_active {
        Ok(user)
    } else {
        Err(LoginError::UserNotAllowed)
    }
}

#[cfg(test)]
mod auto_create_tests;

#[cfg(test)]
mod tests;
