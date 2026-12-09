mod common;

use std::time::Duration;

use bi_store::StoreError;
use bi_store::models::Role;
use bi_store::repos::{sessions, users};
use sqlx::types::chrono::{NaiveDateTime, Utc};

const ISSUER: &str = "https://accounts.google.com";

const HOUR: Duration = Duration::from_secs(3600);

fn in_future(delta: Duration) -> NaiveDateTime {
    Utc::now().naive_utc() + delta
}

fn in_past(delta: Duration) -> NaiveDateTime {
    Utc::now().naive_utc() - delta
}

#[tokio::test]
async fn email_case_is_one_user() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = users::create(&pool, "Omar@x.com", "Omar", Role::Admin)
        .await
        .unwrap();
    assert_eq!(user.email, "omar@x.com");

    let dup = users::create(&pool, "omar@x.com", "", Role::Viewer).await;
    assert!(matches!(dup, Err(StoreError::Conflict)));

    let found = users::find_by_email(&pool, "OMAR@X.COM")
        .await
        .unwrap()
        .unwrap();
    assert_eq!(found.id, user.id);
    assert_eq!(users::list(&pool).await.unwrap().len(), 1);
}

#[tokio::test]
async fn link_oidc_only_once() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let omar = users::create(&pool, "omar@x.com", "", Role::Viewer)
        .await
        .unwrap();
    let sara = users::create(&pool, "sara@x.com", "", Role::Viewer)
        .await
        .unwrap();

    let linked = users::link_oidc(&pool, omar.id, ISSUER, "sub-1")
        .await
        .unwrap();
    assert_eq!(linked.oidc_sub.as_deref(), Some("sub-1"));
    let found = users::find_by_oidc(&pool, ISSUER, "sub-1")
        .await
        .unwrap()
        .unwrap();
    assert_eq!(found.id, omar.id);

    // A linked row cannot be re-linked to another sub.
    let relink = users::link_oidc(&pool, omar.id, ISSUER, "sub-2").await;
    assert!(matches!(relink, Err(StoreError::Conflict)));
    // The same identity cannot be bound to a second user.
    let steal = users::link_oidc(&pool, sara.id, ISSUER, "sub-1").await;
    assert!(matches!(steal, Err(StoreError::Conflict)));
    let missing = users::link_oidc(&pool, 999, ISSUER, "sub-3").await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn update_role_and_active() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = users::create(&pool, "a@x.com", "", Role::Viewer)
        .await
        .unwrap();
    let updated = users::update(&pool, user.id, Role::Admin, false, None)
        .await
        .unwrap();
    assert_eq!(updated.role, Role::Admin);
    assert!(!updated.is_active);
    let missing = users::update(&pool, 999, Role::Admin, true, None).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn update_name_changes_only_the_name() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = users::create(&pool, "a@x.com", "Old", Role::Admin)
        .await
        .unwrap();
    let renamed = users::update_name(&pool, user.id, "New").await.unwrap();
    assert_eq!(renamed.name, "New");
    assert_eq!(renamed.email, user.email);
    assert_eq!(renamed.role, Role::Admin);
    let missing = users::update_name(&pool, 999, "X").await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn unlink_oidc_clears_the_identity_and_the_sessions() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let omar = users::create(&pool, "omar@x.com", "", Role::Viewer)
        .await
        .unwrap();
    let sara = users::create(&pool, "sara@x.com", "", Role::Viewer)
        .await
        .unwrap();
    users::link_oidc(&pool, omar.id, ISSUER, "sub-1")
        .await
        .unwrap();
    for (id, user) in [("o1", &omar), ("o2", &omar), ("s1", &sara)] {
        sessions::create(&pool, id, user.id, in_future(HOUR))
            .await
            .unwrap();
    }

    let unlinked = users::unlink_oidc(&pool, omar.id).await.unwrap();
    assert_eq!(unlinked.oidc_issuer, None);
    assert_eq!(unlinked.oidc_sub, None);
    for id in ["o1", "o2"] {
        assert!(sessions::find_active(&pool, id).await.unwrap().is_none());
    }
    assert!(sessions::find_active(&pool, "s1").await.unwrap().is_some());

    // The row is free again, so the next sign-in can bind a new identity.
    let relinked = users::link_oidc(&pool, omar.id, ISSUER, "sub-2")
        .await
        .unwrap();
    assert_eq!(relinked.oidc_sub.as_deref(), Some("sub-2"));
    let missing = users::unlink_oidc(&pool, 999).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn active_session_returns_user() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = users::create(&pool, "a@x.com", "", Role::Viewer)
        .await
        .unwrap();
    sessions::create(&pool, "s1", user.id, in_future(HOUR))
        .await
        .unwrap();

    let session = sessions::find_active(&pool, "s1").await.unwrap().unwrap();
    assert_eq!(session.user, user);

    sessions::delete(&pool, "s1").await.unwrap();
    assert!(sessions::find_active(&pool, "s1").await.unwrap().is_none());
    // Deleting again is not an error.
    sessions::delete(&pool, "s1").await.unwrap();
}

#[tokio::test]
async fn expired_session_is_not_returned() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = users::create(&pool, "a@x.com", "", Role::Viewer)
        .await
        .unwrap();
    sessions::create(&pool, "old", user.id, in_past(Duration::from_secs(1)))
        .await
        .unwrap();
    assert!(sessions::find_active(&pool, "old").await.unwrap().is_none());
}

#[tokio::test]
async fn session_of_disabled_user_is_not_returned() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = users::create(&pool, "a@x.com", "", Role::Viewer)
        .await
        .unwrap();
    sessions::create(&pool, "s1", user.id, in_future(HOUR))
        .await
        .unwrap();
    users::update(&pool, user.id, Role::Viewer, false, None)
        .await
        .unwrap();
    assert!(sessions::find_active(&pool, "s1").await.unwrap().is_none());
}

#[tokio::test]
async fn password_hash_is_stored_and_ends_other_sessions() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = users::create(&pool, "a@x.com", "", Role::Viewer)
        .await
        .unwrap();
    assert!(user.password_hash.is_none());
    sessions::create(&pool, "keep", user.id, in_future(HOUR))
        .await
        .unwrap();
    sessions::create(&pool, "drop", user.id, in_future(HOUR))
        .await
        .unwrap();

    let updated = users::set_password_hash(&pool, user.id, "$argon2id$x", Some("keep"))
        .await
        .unwrap();
    assert_eq!(updated.password_hash.as_deref(), Some("$argon2id$x"));
    assert!(
        sessions::find_active(&pool, "keep")
            .await
            .unwrap()
            .is_some()
    );
    assert!(
        sessions::find_active(&pool, "drop")
            .await
            .unwrap()
            .is_none()
    );

    users::set_password_hash(&pool, user.id, "$argon2id$y", None)
        .await
        .unwrap();
    assert!(
        sessions::find_active(&pool, "keep")
            .await
            .unwrap()
            .is_none()
    );
    assert!(matches!(
        users::set_password_hash(&pool, 999, "h", None).await,
        Err(StoreError::NotFound)
    ));
}

#[tokio::test]
async fn first_admin_is_created_once_even_when_concurrent() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    assert!(users::is_empty(&pool).await.unwrap());
    let (a, b) = tokio::join!(
        users::create_first_admin(&pool, "A@x.com", "A", "h1"),
        users::create_first_admin(&pool, "b@x.com", "B", "h2"),
    );
    let created: Vec<_> = [a.unwrap(), b.unwrap()].into_iter().flatten().collect();
    assert_eq!(created.len(), 1);
    assert_eq!(created[0].role, Role::Admin);
    assert!(created[0].password_hash.is_some());
    assert_eq!(users::list(&pool).await.unwrap().len(), 1);
    assert!(!users::is_empty(&pool).await.unwrap());
}
