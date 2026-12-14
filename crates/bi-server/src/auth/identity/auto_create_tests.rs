//! The first sign-in that makes the account: what makes it, and each thing
//! that must not.

use bi_store::models::Role;
use bi_store::repos::roles::{self, RoleFolder, RoleGrants, RoleInput};
use bi_store::repos::users;
use sqlx::SqlitePool;

use super::*;
use crate::auth::admission::SignInRules;
use crate::test_support::{self, fixtures};

const ISSUER: &str = "https://accounts.google.com";

fn rules(domains: &[&str], auto_create: bool) -> SignInRules {
    SignInRules {
        domains: domains.iter().map(|domain| (*domain).to_owned()).collect(),
        from_env: false,
        auto_create,
    }
}

fn on() -> SignInRules {
    rules(&["x.com"], true)
}

fn identity(sub: &str, email: &str) -> Identity {
    Identity {
        issuer: ISSUER.to_owned(),
        subject: sub.to_owned(),
        email: Some(email.to_owned()),
        email_verified: Some(true),
        hosted_domain: Some("x.com".to_owned()),
        name: Some("Ana".to_owned()),
    }
}

/// A database whose setup is done: one admin exists.
async fn set_up() -> (tempfile::TempDir, SqlitePool) {
    let (dir, state) = test_support::state().await.unwrap();
    fixtures::user(&state.pool, "boss@x.com", "Boss", Role::Admin)
        .await
        .unwrap();
    (dir, state.pool)
}

async fn people(pool: &SqlitePool) -> usize {
    users::list(pool).await.unwrap().len()
}

#[tokio::test]
async fn with_the_switch_off_nobody_is_created() {
    let (_dir, pool) = set_up().await;
    let result = sign_in(
        &pool,
        &identity("s", "new@x.com"),
        &rules(&["x.com"], false),
    )
    .await;
    assert!(matches!(result, Err(LoginError::UserNotAllowed)));
    assert_eq!(people(&pool).await, 1);
}

#[tokio::test]
async fn the_first_sign_in_makes_an_active_viewer_bound_to_the_identity() {
    let (_dir, pool) = set_up().await;
    let user = sign_in(&pool, &identity("sub-1", "New@X.com"), &on())
        .await
        .unwrap();
    assert_eq!(
        (user.email.as_str(), user.name.as_str()),
        ("new@x.com", "Ana")
    );
    assert!(user.is_active && user.joined_by_sign_in);
    assert_eq!(
        (user.role, user.role_name.as_str()),
        (Role::Viewer, "مشاهد")
    );
    assert_eq!(user.oidc_sub.as_deref(), Some("sub-1"));

    // The next sign-in finds the account by the identity, and makes no other.
    let again = sign_in(&pool, &identity("sub-1", "new@x.com"), &on())
        .await
        .unwrap();
    assert_eq!(again.id, user.id);
    assert_eq!(people(&pool).await, 2);
}

#[tokio::test]
async fn the_name_is_the_claim_or_else_the_start_of_the_email() {
    let (_dir, pool) = set_up().await;
    for (index, name) in [None, Some(String::new()), Some("   ".to_owned())]
        .into_iter()
        .enumerate()
    {
        let claims = Identity {
            name,
            ..identity(&format!("s{index}"), &format!("ana.k{index}@x.com"))
        };
        let user = sign_in(&pool, &claims, &on()).await.unwrap();
        assert_eq!(user.name, format!("ana.k{index}"));
    }
    let spaced = Identity {
        name: Some("  Ana K  ".to_owned()),
        ..identity("s-last", "last@x.com")
    };
    assert_eq!(sign_in(&pool, &spaced, &on()).await.unwrap().name, "Ana K");
}

#[tokio::test]
async fn a_name_from_the_provider_is_cut_at_one_hundred_characters() {
    let (_dir, pool) = set_up().await;
    let long = Identity {
        name: Some("ن".repeat(300)),
        ..identity("s", "new@x.com")
    };
    let user = sign_in(&pool, &long, &on()).await.unwrap();
    assert_eq!(user.name.chars().count(), 100);

    // The same cut when a known person's name is refreshed.
    let known = fixtures::user(&pool, "known@x.com", "Old", Role::Viewer)
        .await
        .unwrap();
    let long = Identity {
        name: Some("a".repeat(300)),
        ..identity("s-known", "known@x.com")
    };
    let refreshed = sign_in(&pool, &long, &on()).await.unwrap();
    assert_eq!((refreshed.id, refreshed.name.len()), (known.id, 100));
}

#[tokio::test]
async fn an_email_the_provider_has_not_verified_creates_nobody() {
    let (_dir, pool) = set_up().await;
    for verified in [Some(false), None] {
        let claims = Identity {
            email_verified: verified,
            ..identity("s", "new@x.com")
        };
        let result = sign_in(&pool, &claims, &on()).await;
        assert!(matches!(result, Err(LoginError::EmailNotVerified)));
    }
    let no_email = Identity {
        email: None,
        ..identity("s", "new@x.com")
    };
    let result = sign_in(&pool, &no_email, &on()).await;
    assert!(matches!(result, Err(LoginError::EmailNotVerified)));
    assert_eq!(people(&pool).await, 1);
}

#[tokio::test]
async fn a_domain_outside_the_list_creates_nobody() {
    let (_dir, pool) = set_up().await;
    for email in ["a@evil.com", "a@sub.x.com", "a@x.com.evil.com", "a@x.co"] {
        let result = sign_in(&pool, &identity("s", email), &on()).await;
        assert!(
            matches!(result, Err(LoginError::DomainNotAllowed)),
            "{email}"
        );
    }
    assert_eq!(people(&pool).await, 1);
    // The domain is compared without regard to case.
    let user = sign_in(&pool, &identity("s", "Mixed@X.COM"), &on())
        .await
        .unwrap();
    assert_eq!(user.email, "mixed@x.com");
}

#[tokio::test]
async fn an_email_that_is_not_a_plain_address_creates_nobody() {
    let (_dir, pool) = set_up().await;
    let too_long = format!("{}@x.com", "a".repeat(250));
    let bad = ["a@b@x.com", "a b@x.com", "@x.com", "a\t@x.com", &too_long];
    for email in bad {
        let result = sign_in(&pool, &identity("s", email), &on()).await;
        assert!(
            matches!(result, Err(LoginError::UserNotAllowed)),
            "{email:?}"
        );
    }
    assert_eq!(people(&pool).await, 1);
}

#[tokio::test]
async fn an_empty_list_never_means_any_domain() {
    let (_dir, pool) = set_up().await;
    let result = sign_in(&pool, &identity("s", "new@anywhere.com"), &rules(&[], true)).await;
    assert!(matches!(result, Err(LoginError::UserNotAllowed)));
    assert_eq!(people(&pool).await, 1);
}

#[tokio::test]
async fn a_deactivated_person_stays_out_and_stays_deactivated() {
    let (_dir, pool) = set_up().await;
    // By email, never signed in.
    let off = fixtures::user(&pool, "off@x.com", "", Role::Viewer)
        .await
        .unwrap();
    fixtures::deactivate(&pool, off.id).await.unwrap();
    let result = sign_in(&pool, &identity("s-off", "off@x.com"), &on()).await;
    assert!(matches!(result, Err(LoginError::UserNotAllowed)));

    // By identity, after an earlier sign-in made the account.
    let joined = sign_in(&pool, &identity("s-joined", "joined@x.com"), &on())
        .await
        .unwrap();
    fixtures::deactivate(&pool, joined.id).await.unwrap();
    let result = sign_in(&pool, &identity("s-joined", "joined@x.com"), &on()).await;
    assert!(matches!(result, Err(LoginError::UserNotAllowed)));

    assert_eq!(people(&pool).await, 3);
    for id in [off.id, joined.id] {
        assert!(!users::get(&pool, id).await.unwrap().is_active);
    }
}

#[tokio::test]
async fn nobody_becomes_an_admin_by_signing_in() {
    let (_dir, pool) = set_up().await;
    let admin_role = roles::list(&pool).await.unwrap().remove(0);
    assert!(admin_role.is_admin && admin_role.users == 1);
    // Not for the email an admin would have, nor for any other.
    for email in ["admin@x.com", "boss2@x.com", "root@x.com"] {
        let user = sign_in(&pool, &identity(email, email), &on())
            .await
            .unwrap();
        assert_eq!(user.role, Role::Viewer, "{email}");
    }
    assert_eq!(roles::get(&pool, admin_role.id).await.unwrap().users, 1);
}

#[tokio::test]
async fn before_the_first_admin_exists_nobody_is_created() {
    let (_dir, state) = test_support::state().await.unwrap();
    let result = sign_in(&state.pool, &identity("s", "new@x.com"), &on()).await;
    assert!(matches!(result, Err(LoginError::UserNotAllowed)));
    // The setup page stays open for the real first admin.
    assert!(users::is_empty(&state.pool).await.unwrap());
}

#[tokio::test]
async fn a_person_an_admin_added_signs_in_as_before() {
    let (_dir, pool) = set_up().await;
    let added = fixtures::user(&pool, "added@x.com", "Added", Role::Viewer)
        .await
        .unwrap();
    let user = sign_in(&pool, &identity("sub-added", "added@x.com"), &on())
        .await
        .unwrap();
    assert_eq!(user.id, added.id);
    assert!(!user.joined_by_sign_in);
    assert_eq!(user.oidc_sub.as_deref(), Some("sub-added"));
    assert_eq!(people(&pool).await, 2);
}

#[tokio::test]
async fn two_first_sign_ins_of_one_person_make_one_account() {
    let (_dir, pool) = set_up().await;
    let rules = on();
    // The two reads of a sign-in are apart, so the race has more than one way
    // to go: many people, each signing in twice at once.
    for n in 0..30 {
        let claims = identity(&format!("sub-{n}"), &format!("new{n}@x.com"));
        let (a, b) = tokio::join!(
            sign_in(&pool, &claims, &rules),
            sign_in(&pool, &claims, &rules)
        );
        let (a, b) = (a.unwrap(), b.unwrap());
        assert_eq!(a.id, b.id, "person {n}");
    }
    assert_eq!(people(&pool).await, 31);
}

#[tokio::test]
async fn two_identities_for_one_email_make_one_account() {
    let (_dir, pool) = set_up().await;
    let rules = on();
    let first = identity("sub-a", "new@x.com");
    let second = identity("sub-b", "new@x.com");
    let (a, b) = tokio::join!(
        sign_in(&pool, &first, &rules),
        sign_in(&pool, &second, &rules)
    );
    let outcomes = [a.map(|u| u.id), b.map(|u| u.id)];
    let made = outcomes.iter().filter(|o| o.is_ok()).count();
    let refused = outcomes
        .iter()
        .filter(|o| matches!(o, Err(LoginError::AccountLinkedElsewhere)))
        .count();
    assert_eq!((made, refused), (1, 1), "{outcomes:?}");
    assert_eq!(people(&pool).await, 2);
}

#[tokio::test]
async fn a_viewer_role_that_grants_access_creates_nobody() {
    let (_dir, pool) = set_up().await;
    let folder = fixtures::folder(&pool, "Sales", 0).await;
    let role = fixtures::role_id(&pool, "مشاهد").await;
    let granted = RoleInput {
        name: "مشاهد".to_owned(),
        grants: RoleGrants {
            folders: vec![RoleFolder {
                folder_id: folder.id,
                can_build: false,
            }],
            databases: vec![],
        },
    };
    roles::update(&pool, role, &granted).await.unwrap();
    let result = sign_in(&pool, &identity("s", "new@x.com"), &on()).await;
    assert!(matches!(result, Err(LoginError::UserNotAllowed)));
    assert_eq!(people(&pool).await, 1);
}

#[tokio::test]
async fn a_look_alike_of_a_listed_domain_creates_nobody() {
    let (_dir, pool) = set_up().await;
    // The Kelvin sign lowercases to a plain k in Unicode, and a dotless or a
    // dotted capital i is another letter: none of them is the listed domain.
    let rules = rules(&["kx.com", "ix.com"], true);
    for domain in ["\u{212a}x.com", "\u{130}x.com", "\u{131}x.com"] {
        let result = sign_in(&pool, &identity("s", &format!("a@{domain}")), &rules).await;
        assert!(
            matches!(result, Err(LoginError::DomainNotAllowed)),
            "{domain}"
        );
    }
    assert_eq!(people(&pool).await, 1);
}

#[tokio::test]
async fn an_email_with_a_letter_outside_ascii_creates_nobody() {
    let (_dir, pool) = set_up().await;
    for email in ["ni\u{f1}o@x.com", "\u{212a}elvin@x.com"] {
        let result = sign_in(&pool, &identity("s", email), &on()).await;
        assert!(matches!(result, Err(LoginError::UserNotAllowed)), "{email}");
    }
    assert_eq!(people(&pool).await, 1);
}

#[tokio::test]
async fn a_name_cannot_carry_a_line_break_or_reorder_what_is_shown() {
    let (_dir, pool) = set_up().await;
    // A line feed, a tab, a right-to-left override and an isolate are not a
    // name: the people list and the mail headers show what is left.
    let name = "Ana\n\tK\u{202e}evil\u{2066}!\u{200f}";
    let claims = Identity {
        name: Some(name.to_owned()),
        ..identity("s", "new@x.com")
    };
    let user = sign_in(&pool, &claims, &on()).await.unwrap();
    assert_eq!(user.name, "AnaKevil!");

    // Nothing left of it: the start of the email stands in.
    let empty = Identity {
        name: Some("\n\u{202e}".to_owned()),
        ..identity("s2", "other@x.com")
    };
    assert_eq!(sign_in(&pool, &empty, &on()).await.unwrap().name, "other");

    // The refresh of a known person's name is cleaned the same way.
    let known = fixtures::user(&pool, "known@x.com", "Old", Role::Viewer)
        .await
        .unwrap();
    let claims = Identity {
        name: Some("New\u{202e}\n".to_owned()),
        ..identity("s3", "known@x.com")
    };
    let refreshed = sign_in(&pool, &claims, &on()).await.unwrap();
    assert_eq!((refreshed.id, refreshed.name.as_str()), (known.id, "New"));
}
