//! `users::create_from_sign_in`: the account of a person who signs in with an
//! identity provider and has none. It is written with its role in one
//! transaction, and it is never an admin's.

mod common;

use bi_store::StoreError;
use bi_store::models::Role;
use bi_store::repos::roles::{self, RoleDatabase, RoleFolder, RoleGrants, RoleInput};
use bi_store::repos::users;
use sqlx::SqlitePool;

const ISSUER: &str = "https://accounts.google.com";

async fn users_count(pool: &SqlitePool) -> common::TestResult<i64> {
    Ok(sqlx::query_scalar("SELECT COUNT(*) FROM users")
        .fetch_one(pool)
        .await?)
}

async fn roles_count(pool: &SqlitePool) -> common::TestResult<i64> {
    Ok(sqlx::query_scalar("SELECT COUNT(*) FROM roles")
        .fetch_one(pool)
        .await?)
}

async fn held_roles_count(pool: &SqlitePool) -> common::TestResult<i64> {
    Ok(sqlx::query_scalar("SELECT COUNT(*) FROM user_roles")
        .fetch_one(pool)
        .await?)
}

/// Gives the role named "مشاهد" what `grants` says.
async fn grant_the_viewer(pool: &SqlitePool, grants: RoleGrants) -> common::TestResult<()> {
    let id = common::role_id(pool, "مشاهد").await?;
    let input = RoleInput {
        name: "مشاهد".to_owned(),
        grants,
    };
    roles::update(pool, id, &input).await?;
    Ok(())
}

#[tokio::test]
async fn a_person_who_signs_in_gets_an_active_viewer_account() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = users::create_from_sign_in(&pool, "Ana@X.com", "Ana", ISSUER, "sub-1")
        .await
        .unwrap()
        .unwrap();
    assert_eq!(
        (user.email.as_str(), user.name.as_str()),
        ("ana@x.com", "Ana")
    );
    assert!(user.is_active && user.joined_by_sign_in);
    assert_eq!(user.role, Role::Viewer);
    assert_eq!(user.role_name, "مشاهد");
    assert_eq!(user.oidc_issuer.as_deref(), Some(ISSUER));
    assert_eq!(user.oidc_sub.as_deref(), Some("sub-1"));
    assert!(user.password_hash.is_none());
    let found = users::find_by_oidc(&pool, ISSUER, "sub-1").await.unwrap();
    assert_eq!(found.map(|u| u.id), Some(user.id));
}

#[tokio::test]
async fn people_an_admin_adds_are_not_marked() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let added = common::viewer(&pool, "a@x.com").await.unwrap();
    let admin = users::create_admin(&pool, "b@x.com", "").await.unwrap();
    assert!(!added.joined_by_sign_in && !admin.joined_by_sign_in);
}

#[tokio::test]
async fn the_empty_role_is_made_again_when_it_was_deleted() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let gone = common::role_id(&pool, "مشاهد").await.unwrap();
    roles::delete(&pool, gone).await.unwrap();
    let user = users::create_from_sign_in(&pool, "a@x.com", "", ISSUER, "s")
        .await
        .unwrap()
        .unwrap();
    assert_eq!(
        (user.role, user.role_name.as_str()),
        (Role::Viewer, "مشاهد")
    );
    let made = roles::get(&pool, user.role_id).await.unwrap();
    assert!(made.grants.folders.is_empty() && made.grants.databases.is_empty());
    // Two roles again: the admin's and this one.
    assert_eq!(roles_count(&pool).await.unwrap(), 2);
}

#[tokio::test]
async fn a_role_that_grants_something_creates_nobody() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = common::folder(&pool, "Sales").await.unwrap();
    let project = common::project(&pool, "shop").await.unwrap();
    let granted = [
        RoleGrants {
            folders: vec![RoleFolder {
                folder_id: folder.id,
                can_build: false,
            }],
            databases: vec![],
        },
        RoleGrants {
            folders: vec![],
            databases: vec![RoleDatabase {
                builder_only: false,
                project_id: project.id,
            }],
        },
    ];
    for grants in granted {
        grant_the_viewer(&pool, grants).await.unwrap();
        let made = users::create_from_sign_in(&pool, "a@x.com", "", ISSUER, "s")
            .await
            .unwrap();
        assert!(made.is_none());
        assert_eq!(users_count(&pool).await.unwrap(), 0);
    }
    // Emptied again, it takes people again.
    grant_the_viewer(&pool, RoleGrants::default())
        .await
        .unwrap();
    let made = users::create_from_sign_in(&pool, "a@x.com", "", ISSUER, "s")
        .await
        .unwrap();
    assert!(made.is_some());
}

#[tokio::test]
async fn a_known_email_or_identity_is_a_conflict_and_writes_nothing() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    common::viewer(&pool, "a@x.com").await.unwrap();
    users::create_from_sign_in(&pool, "b@x.com", "", ISSUER, "sub-b")
        .await
        .unwrap();
    let same_email = users::create_from_sign_in(&pool, "A@X.com", "", ISSUER, "sub-new").await;
    assert!(matches!(same_email, Err(StoreError::Conflict)));
    let same_identity = users::create_from_sign_in(&pool, "c@x.com", "", ISSUER, "sub-b").await;
    assert!(matches!(same_identity, Err(StoreError::Conflict)));
    assert_eq!(users_count(&pool).await.unwrap(), 2);
    assert_eq!(held_roles_count(&pool).await.unwrap(), 2);
}

#[tokio::test]
async fn a_refused_account_leaves_no_role_behind() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    // The person holds another role, and "مشاهد" is gone: a second account for
    // the email fails after the transaction made the role again.
    let analyst = RoleInput {
        name: "Analyst".to_owned(),
        grants: RoleGrants::default(),
    };
    let analyst = roles::create(&pool, &analyst).await.unwrap();
    users::create(&pool, "a@x.com", "", analyst.id)
        .await
        .unwrap();
    let gone = common::role_id(&pool, "مشاهد").await.unwrap();
    roles::delete(&pool, gone).await.unwrap();
    let before = roles_count(&pool).await.unwrap();
    let refused = users::create_from_sign_in(&pool, "a@x.com", "", ISSUER, "s").await;
    assert!(matches!(refused, Err(StoreError::Conflict)));
    assert_eq!(roles_count(&pool).await.unwrap(), before);
}

#[tokio::test]
async fn two_sign_ins_of_one_email_at_once_make_one_account() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let first = users::create_from_sign_in(&pool, "a@x.com", "", ISSUER, "sub");
    let second = users::create_from_sign_in(&pool, "a@x.com", "", ISSUER, "sub");
    let (a, b) = tokio::join!(first, second);
    let outcomes = [a.map(|u| u.is_some()), b.map(|u| u.is_some())];
    let made = outcomes.iter().filter(|o| matches!(o, Ok(true))).count();
    let lost = outcomes
        .iter()
        .filter(|o| matches!(o, Err(StoreError::Conflict)))
        .count();
    assert_eq!((made, lost), (1, 1), "{outcomes:?}");
    assert_eq!(users_count(&pool).await.unwrap(), 1);
}
