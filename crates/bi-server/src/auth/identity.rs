//! What the OIDC callback checks once the provider has answered, kept apart
//! from the HTTP exchange so every rule is testable with plain values.

use bi_store::StoreError;
use bi_store::models::User;
use bi_store::repos::users;
use openidconnect::{Nonce, NonceVerifier};
use sqlx::SqlitePool;

use crate::error::AppError;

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
    pub name: Option<String>,
}

/// Every rule in order: the identity, then the account, then the name.
pub async fn sign_in(
    pool: &SqlitePool,
    identity: &Identity,
    allowed_domains: &[String],
) -> Result<User, LoginError> {
    let email = check_identity(identity, allowed_domains)?;
    let user = resolve_user(pool, identity, email).await?;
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

/// Returns the email the rules accept: present, verified by the provider,
/// and inside `ALLOWED_EMAIL_DOMAINS` when that list is set.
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
    if allowed_domains.is_empty() {
        return Ok(email);
    }
    let domain = email
        .rsplit_once('@')
        .map(|(_, domain)| domain.to_lowercase())
        .ok_or(LoginError::DomainNotAllowed)?;
    if allowed_domains.contains(&domain) {
        Ok(email)
    } else {
        Err(LoginError::DomainNotAllowed)
    }
}

/// The account-linking rules of section 7, item 10:
/// 1. A known `(issuer, sub)` finds its user, whatever the email is now.
/// 2. Otherwise the identity is linked to the active user with this email,
///    if that user is not linked yet.
/// 3. A user already linked to another identity is refused; only an admin
///    can relink it.
async fn resolve_user(
    pool: &SqlitePool,
    identity: &Identity,
    email: &str,
) -> Result<User, LoginError> {
    if let Some(user) = users::find_by_oidc(pool, &identity.issuer, &identity.subject).await? {
        return active(user);
    }
    let user = users::find_by_email(pool, email)
        .await?
        .ok_or(LoginError::UserNotAllowed)
        .and_then(active)?;
    if user.oidc_sub.is_some() {
        return Err(LoginError::AccountLinkedElsewhere);
    }
    match users::link_oidc(pool, user.id, &identity.issuer, &identity.subject).await {
        Ok(user) => Ok(user),
        // Another sign-in linked the row between our read and this write.
        Err(StoreError::Conflict) => Err(LoginError::AccountLinkedElsewhere),
        Err(err) => Err(err.into()),
    }
}

/// The provider owns the display name, so each sign-in copies it over when
/// it changed. A missing or empty claim keeps the stored name.
async fn refresh_name(
    pool: &SqlitePool,
    user: User,
    name: Option<&str>,
) -> Result<User, LoginError> {
    match name {
        Some(name) if !name.is_empty() && name != user.name => {
            Ok(users::update_name(pool, user.id, name).await?)
        }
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
mod tests {
    use bi_store::models::Role;

    use super::*;
    use crate::test_support;

    const ISSUER: &str = "https://accounts.google.com";

    fn identity(sub: &str, email: &str) -> Identity {
        Identity {
            issuer: ISSUER.to_owned(),
            subject: sub.to_owned(),
            email: Some(email.to_owned()),
            email_verified: Some(true),
            name: None,
        }
    }

    #[test]
    fn wrong_state_is_rejected() {
        assert!(check_state("abc", Some("abc")).is_ok());
        assert!(matches!(
            check_state("abc", Some("abd")),
            Err(LoginError::InvalidState)
        ));
        assert!(matches!(
            check_state("abc", None),
            Err(LoginError::InvalidState)
        ));
    }

    #[test]
    fn wrong_nonce_is_rejected() {
        let expected = Nonce::new("n-1".to_owned());
        assert!(check_nonce(&expected, Some(&Nonce::new("n-1".to_owned()))).is_ok());
        assert!(matches!(
            check_nonce(&expected, Some(&Nonce::new("n-2".to_owned()))),
            Err(LoginError::InvalidNonce)
        ));
        assert!(matches!(
            check_nonce(&expected, None),
            Err(LoginError::InvalidNonce)
        ));
    }

    #[test]
    fn unverified_email_is_rejected() {
        for verified in [Some(false), None] {
            let unverified = Identity {
                email_verified: verified,
                ..identity("s", "a@x.com")
            };
            assert!(matches!(
                check_identity(&unverified, &[]),
                Err(LoginError::EmailNotVerified)
            ));
        }
    }

    #[test]
    fn domain_outside_the_allowed_list_is_rejected() {
        let allowed = ["x.com".to_owned()];
        assert_eq!(
            check_identity(&identity("s", "a@X.com"), &allowed).unwrap(),
            "a@X.com"
        );
        assert!(matches!(
            check_identity(&identity("s", "a@evil.com"), &allowed),
            Err(LoginError::DomainNotAllowed)
        ));
        assert!(matches!(
            check_identity(&identity("s", "a@sub.x.com"), &allowed),
            Err(LoginError::DomainNotAllowed)
        ));
    }

    #[tokio::test]
    async fn unknown_email_is_rejected() {
        let (_dir, state) = test_support::state().await.unwrap();
        let result = sign_in(&state.pool, &identity("s", "nobody@x.com"), &[]).await;
        assert!(matches!(result, Err(LoginError::UserNotAllowed)));
    }

    #[tokio::test]
    async fn inactive_user_is_rejected() {
        let (_dir, state) = test_support::state().await.unwrap();
        let user = users::create(&state.pool, "a@x.com", "", Role::Viewer)
            .await
            .unwrap();
        users::update(&state.pool, user.id, Role::Viewer, false, None)
            .await
            .unwrap();
        let result = sign_in(&state.pool, &identity("s", "a@x.com"), &[]).await;
        assert!(matches!(result, Err(LoginError::UserNotAllowed)));
    }

    #[tokio::test]
    async fn first_sign_in_links_the_identity() {
        let (_dir, state) = test_support::state().await.unwrap();
        let user = users::create(&state.pool, "a@x.com", "", Role::Viewer)
            .await
            .unwrap();
        let signed_in = sign_in(&state.pool, &identity("sub-1", "A@X.com"), &[])
            .await
            .unwrap();
        assert_eq!(signed_in.id, user.id);
        assert_eq!(signed_in.oidc_issuer.as_deref(), Some(ISSUER));
        assert_eq!(signed_in.oidc_sub.as_deref(), Some("sub-1"));
    }

    #[tokio::test]
    async fn email_linked_to_another_sub_is_rejected() {
        let (_dir, state) = test_support::state().await.unwrap();
        users::create(&state.pool, "a@x.com", "", Role::Viewer)
            .await
            .unwrap();
        sign_in(&state.pool, &identity("sub-1", "a@x.com"), &[])
            .await
            .unwrap();
        let result = sign_in(&state.pool, &identity("sub-2", "a@x.com"), &[]).await;
        assert!(matches!(result, Err(LoginError::AccountLinkedElsewhere)));
        assert_eq!(
            LoginError::AccountLinkedElsewhere.code(),
            "account_linked_elsewhere"
        );
    }

    #[tokio::test]
    async fn later_sign_in_finds_the_user_by_sub_even_after_an_email_change() {
        let (_dir, state) = test_support::state().await.unwrap();
        let user = users::create(&state.pool, "a@x.com", "", Role::Viewer)
            .await
            .unwrap();
        sign_in(&state.pool, &identity("sub-1", "a@x.com"), &[])
            .await
            .unwrap();
        let again = sign_in(&state.pool, &identity("sub-1", "renamed@x.com"), &[])
            .await
            .unwrap();
        assert_eq!(again.id, user.id);
    }

    #[tokio::test]
    async fn a_missing_or_empty_name_claim_keeps_the_stored_name() {
        let (_dir, state) = test_support::state().await.unwrap();
        users::create(&state.pool, "a@x.com", "Kept", Role::Viewer)
            .await
            .unwrap();
        for name in [None, Some(String::new())] {
            let claims = Identity {
                name,
                ..identity("sub-1", "a@x.com")
            };
            let user = sign_in(&state.pool, &claims, &[]).await.unwrap();
            assert_eq!(user.name, "Kept");
        }
    }

    #[tokio::test]
    async fn deactivated_linked_user_is_rejected() {
        let (_dir, state) = test_support::state().await.unwrap();
        let user = users::create(&state.pool, "a@x.com", "", Role::Viewer)
            .await
            .unwrap();
        sign_in(&state.pool, &identity("sub-1", "a@x.com"), &[])
            .await
            .unwrap();
        users::update(&state.pool, user.id, Role::Viewer, false, None)
            .await
            .unwrap();
        let result = sign_in(&state.pool, &identity("sub-1", "a@x.com"), &[]).await;
        assert!(matches!(result, Err(LoginError::UserNotAllowed)));
    }
}
