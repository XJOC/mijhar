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
    let user = users::create_admin(&pool, "Omar@x.com", "Omar")
        .await
        .unwrap();
    assert_eq!(user.email, "omar@x.com");

    let role = common::role_id(&pool, "مشاهد").await.unwrap();
    let dup = users::create(&pool, "omar@x.com", "", role).await;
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
    let omar = common::viewer(&pool, "omar@x.com").await.unwrap();
    let sara = common::viewer(&pool, "sara@x.com").await.unwrap();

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
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    let admin = common::role_id(&pool, "مدير").await.unwrap();
    let updated = users::update(&pool, user.id, admin, false).await.unwrap();
    assert_eq!(updated.role, Role::Admin);
    assert!(!updated.is_active);
    let missing = users::update(&pool, 999, admin, true).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

/// What a user is comes from the role they hold, and from nowhere else.
#[tokio::test]
async fn the_role_a_user_holds_says_what_they_are() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let admin_role = common::role_id(&pool, "مدير").await.unwrap();
    let viewer = common::viewer(&pool, "v@x.com").await.unwrap();
    assert_eq!(
        (viewer.role, viewer.role_name.as_str()),
        (Role::Viewer, "مشاهد")
    );
    let admin = users::create_admin(&pool, "a@x.com", "").await.unwrap();
    assert_eq!(
        (admin.role, admin.role_id, admin.role_name.as_str()),
        (Role::Admin, admin_role, "مدير")
    );

    sessions::create(&pool, "s", viewer.id, in_future(HOUR))
        .await
        .unwrap();
    users::update(&pool, viewer.id, admin_role, true)
        .await
        .unwrap();
    // The next read of the session sees the new role.
    let session = sessions::find_active(&pool, "s").await.unwrap().unwrap();
    assert_eq!(
        (session.user.role, session.user.role_id),
        (Role::Admin, admin_role)
    );
}

/// A role that does not exist stores nothing, and a user is never left
/// without one.
#[tokio::test]
async fn a_missing_role_is_refused_and_changes_nothing() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let made = users::create(&pool, "n@x.com", "", 999).await;
    assert!(matches!(made, Err(StoreError::InvalidInput)), "{made:?}");
    assert!(users::is_empty(&pool).await.unwrap());

    let user = common::viewer(&pool, "v@x.com").await.unwrap();
    sessions::create(&pool, "s", user.id, in_future(HOUR))
        .await
        .unwrap();
    let changed = users::update(&pool, user.id, 999, false).await;
    assert!(
        matches!(changed, Err(StoreError::InvalidInput)),
        "{changed:?}"
    );
    assert_eq!(users::get(&pool, user.id).await.unwrap(), user);
    assert!(sessions::find_active(&pool, "s").await.unwrap().is_some());
}

#[tokio::test]
async fn update_name_changes_only_the_name() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = users::create_admin(&pool, "a@x.com", "Old").await.unwrap();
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
    let omar = common::viewer(&pool, "omar@x.com").await.unwrap();
    let sara = common::viewer(&pool, "sara@x.com").await.unwrap();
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
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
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
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    sessions::create(&pool, "old", user.id, in_past(Duration::from_secs(1)))
        .await
        .unwrap();
    assert!(sessions::find_active(&pool, "old").await.unwrap().is_none());
}

#[tokio::test]
async fn session_of_disabled_user_is_not_returned() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    sessions::create(&pool, "s1", user.id, in_future(HOUR))
        .await
        .unwrap();
    users::update(&pool, user.id, user.role_id, false)
        .await
        .unwrap();
    assert!(sessions::find_active(&pool, "s1").await.unwrap().is_none());
}

#[tokio::test]
async fn deactivation_permanently_ends_only_that_users_sessions() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    let other = common::viewer(&pool, "b@x.com").await.unwrap();
    for (id, owner) in [("one", user.id), ("two", user.id), ("other", other.id)] {
        sessions::create(&pool, id, owner, in_future(HOUR))
            .await
            .unwrap();
    }

    users::update(&pool, user.id, user.role_id, false)
        .await
        .unwrap();
    let remaining: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sessions WHERE user_id = ?")
        .bind(user.id)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(remaining, 0);
    assert!(
        sessions::find_active(&pool, "other")
            .await
            .unwrap()
            .is_some()
    );

    users::update(&pool, user.id, user.role_id, true)
        .await
        .unwrap();
    for id in ["one", "two"] {
        assert!(sessions::find_active(&pool, id).await.unwrap().is_none());
    }
}

#[tokio::test]
async fn reactivation_discards_sessions_from_before_the_upgrade() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    users::update(&pool, user.id, user.role_id, false)
        .await
        .unwrap();
    // A database upgraded with an inactive account can still contain session rows.
    sessions::create(&pool, "old", user.id, in_future(HOUR))
        .await
        .unwrap();
    assert!(sessions::find_active(&pool, "old").await.unwrap().is_none());

    let active = users::update(&pool, user.id, user.role_id, true)
        .await
        .unwrap();
    assert!(active.is_active);
    assert!(sessions::find_active(&pool, "old").await.unwrap().is_none());
    sessions::create(&pool, "new", user.id, in_future(HOUR))
        .await
        .unwrap();
    assert!(sessions::find_active(&pool, "new").await.unwrap().is_some());
}

#[tokio::test]
async fn password_hash_is_stored_and_ends_other_sessions() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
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

/// The password may be replaced, or the account disabled, while the one that
/// signs in is being hashed.
#[tokio::test]
async fn a_verified_session_takes_the_password_as_it_is_now_and_an_active_account() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    let open = async |id: &str, verified: &str| {
        let created = sessions::create_verified(&pool, id, user.id, verified, in_future(HOUR))
            .await
            .unwrap();
        let found = sessions::find_active(&pool, id).await.unwrap();
        (created, found.map(|session| session.user.id))
    };
    assert_eq!(open("no password yet", "old").await, (false, None));
    users::set_password_hash(&pool, user.id, "old", None)
        .await
        .unwrap();
    assert_eq!(open("right", "old").await, (true, Some(user.id)));
    users::set_password_hash(&pool, user.id, "new", None)
        .await
        .unwrap();
    assert_eq!(open("late", "old").await, (false, None));
    sqlx::query("UPDATE users SET is_active = 0 WHERE id = ?")
        .bind(user.id)
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(open("disabled", "new").await, (false, None));
    let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sessions")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(left, 0);
}
