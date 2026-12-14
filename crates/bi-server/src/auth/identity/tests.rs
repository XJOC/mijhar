use bi_store::models::Role;

use super::*;
use crate::test_support;
use crate::test_support::fixtures;

const ISSUER: &str = "https://accounts.google.com";

fn identity(sub: &str, email: &str) -> Identity {
    Identity {
        issuer: ISSUER.to_owned(),
        subject: sub.to_owned(),
        email: Some(email.to_owned()),
        email_verified: Some(true),
        hosted_domain: Some("x.com".to_owned()),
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
    let result = sign_in(
        &state.pool,
        &identity("s", "nobody@x.com"),
        &SignInRules::default(),
    )
    .await;
    assert!(matches!(result, Err(LoginError::UserNotAllowed)));
}

#[tokio::test]
async fn inactive_user_is_rejected() {
    let (_dir, state) = test_support::state().await.unwrap();
    let user = fixtures::user(&state.pool, "a@x.com", "", Role::Viewer)
        .await
        .unwrap();
    fixtures::deactivate(&state.pool, user.id).await.unwrap();
    let result = sign_in(
        &state.pool,
        &identity("s", "a@x.com"),
        &SignInRules::default(),
    )
    .await;
    assert!(matches!(result, Err(LoginError::UserNotAllowed)));
}

#[tokio::test]
async fn first_sign_in_links_the_identity() {
    let (_dir, state) = test_support::state().await.unwrap();
    let user = fixtures::user(&state.pool, "a@x.com", "", Role::Viewer)
        .await
        .unwrap();
    let signed_in = sign_in(
        &state.pool,
        &identity("sub-1", "A@X.com"),
        &SignInRules::default(),
    )
    .await
    .unwrap();
    assert_eq!(signed_in.id, user.id);
    assert_eq!(signed_in.oidc_issuer.as_deref(), Some(ISSUER));
    assert_eq!(signed_in.oidc_sub.as_deref(), Some("sub-1"));
}

#[tokio::test]
async fn email_linked_to_another_sub_is_rejected() {
    let (_dir, state) = test_support::state().await.unwrap();
    fixtures::user(&state.pool, "a@x.com", "", Role::Viewer)
        .await
        .unwrap();
    sign_in(
        &state.pool,
        &identity("sub-1", "a@x.com"),
        &SignInRules::default(),
    )
    .await
    .unwrap();
    let result = sign_in(
        &state.pool,
        &identity("sub-2", "a@x.com"),
        &SignInRules::default(),
    )
    .await;
    assert!(matches!(result, Err(LoginError::AccountLinkedElsewhere)));
    assert_eq!(
        LoginError::AccountLinkedElsewhere.code(),
        "account_linked_elsewhere"
    );
}

#[tokio::test]
async fn later_sign_in_finds_the_user_by_sub_even_after_an_email_change() {
    let (_dir, state) = test_support::state().await.unwrap();
    let user = fixtures::user(&state.pool, "a@x.com", "", Role::Viewer)
        .await
        .unwrap();
    sign_in(
        &state.pool,
        &identity("sub-1", "a@x.com"),
        &SignInRules::default(),
    )
    .await
    .unwrap();
    let again = sign_in(
        &state.pool,
        &identity("sub-1", "renamed@x.com"),
        &SignInRules::default(),
    )
    .await
    .unwrap();
    assert_eq!(again.id, user.id);
}

#[tokio::test]
async fn a_missing_or_empty_name_claim_keeps_the_stored_name() {
    let (_dir, state) = test_support::state().await.unwrap();
    fixtures::user(&state.pool, "a@x.com", "Kept", Role::Viewer)
        .await
        .unwrap();
    for name in [None, Some(String::new())] {
        let claims = Identity {
            name,
            ..identity("sub-1", "a@x.com")
        };
        let user = sign_in(&state.pool, &claims, &SignInRules::default())
            .await
            .unwrap();
        assert_eq!(user.name, "Kept");
    }
}

#[tokio::test]
async fn deactivated_linked_user_is_rejected() {
    let (_dir, state) = test_support::state().await.unwrap();
    let user = fixtures::user(&state.pool, "a@x.com", "", Role::Viewer)
        .await
        .unwrap();
    sign_in(
        &state.pool,
        &identity("sub-1", "a@x.com"),
        &SignInRules::default(),
    )
    .await
    .unwrap();
    fixtures::deactivate(&state.pool, user.id).await.unwrap();
    let result = sign_in(
        &state.pool,
        &identity("sub-1", "a@x.com"),
        &SignInRules::default(),
    )
    .await;
    assert!(matches!(result, Err(LoginError::UserNotAllowed)));
}

#[test]
fn google_requires_the_hosted_domain_and_the_email_domain_to_be_allowed() {
    let mut claims = identity("s", "person@alias.example");
    let allowed = ["alias.example".to_owned(), "org.example".to_owned()];
    for domain in [
        None,
        Some(""),
        Some("other.example"),
        Some("sub.org.example"),
        Some(" org.example"),
    ] {
        claims.hosted_domain = domain.map(str::to_owned);
        assert!(matches!(
            check_identity(&claims, &allowed),
            Err(LoginError::DomainNotAllowed)
        ));
    }
    claims.hosted_domain = Some("ORG.EXAMPLE".to_owned());
    assert!(check_identity(&claims, &allowed).is_ok());
    assert!(check_identity(&claims, &allowed[1..]).is_err());
    claims.issuer = "https://id.company.example".to_owned();
    claims.hosted_domain = None;
    assert!(check_identity(&claims, &allowed).is_ok());
}

#[tokio::test]
async fn google_checks_workspace_before_creation_linking_and_later_sign_ins() {
    let (_dir, state) = test_support::state().await.unwrap();
    let admin = fixtures::user(&state.pool, "a@x.com", "Admin", Role::Admin)
        .await
        .unwrap();
    let rules = SignInRules {
        domains: vec!["x.com".to_owned()],
        auto_create: true,
        ..SignInRules::default()
    };
    for email in ["new@x.com", "a@x.com"] {
        let claims = Identity {
            hosted_domain: None,
            ..identity("s", email)
        };
        let result = sign_in(&state.pool, &claims, &rules).await;
        assert!(matches!(result, Err(LoginError::DomainNotAllowed)));
    }
    let people = users::list(&state.pool).await.unwrap();
    assert_eq!(people.len(), 1);
    assert!(people[0].oidc_sub.is_none());

    let mut claims = identity("s", "a@x.com");
    let linked = sign_in(&state.pool, &claims, &rules).await.unwrap();
    assert_eq!(linked.id, admin.id);
    assert_eq!(linked.role_id, admin.role_id);
    claims.hosted_domain = Some("another.example".to_owned());
    claims.name = Some("Other".to_owned());
    let result = sign_in(&state.pool, &claims, &rules).await;
    assert!(matches!(result, Err(LoginError::DomainNotAllowed)));
    assert_eq!(
        users::get(&state.pool, admin.id).await.unwrap().name,
        "Admin"
    );
}

#[tokio::test]
async fn google_without_a_domain_list_requires_authority_for_a_first_email_link() {
    let (_dir, state) = test_support::state().await.unwrap();
    let rules = SignInRules::default();
    let mut claims = identity("s", "a@x.com");
    let owner = fixtures::user(&state.pool, "a@x.com", "", Role::Viewer)
        .await
        .unwrap();
    claims.hosted_domain = None;
    assert!(sign_in(&state.pool, &claims, &rules).await.is_err());
    assert!(
        users::get(&state.pool, owner.id)
            .await
            .unwrap()
            .oidc_sub
            .is_none()
    );
    users::link_oidc(&state.pool, owner.id, &claims.issuer, &claims.subject)
        .await
        .unwrap();
    assert_eq!(
        sign_in(&state.pool, &claims, &rules).await.unwrap().id,
        owner.id
    );

    let gmail = fixtures::user(&state.pool, "b@gmail.com", "", Role::Viewer)
        .await
        .unwrap();
    let personal = Identity {
        hosted_domain: None,
        ..identity("b", "b@gmail.com")
    };
    assert_eq!(
        sign_in(&state.pool, &personal, &rules).await.unwrap().id,
        gmail.id
    );
    assert!(check_identity(&personal, &["gmail.com".to_owned()]).is_err());
}
