//! Who may sign in with the identity provider: the domains and the switch for
//! making accounts at the first sign-in, two rows of `app_settings`.

mod common;

use bi_store::repos::settings::{self, SignInSettings};
use sqlx::SqlitePool;

async fn rows(pool: &SqlitePool) -> common::TestResult<Vec<String>> {
    Ok(
        sqlx::query_scalar("SELECT key FROM app_settings ORDER BY key")
            .fetch_all(pool)
            .await?,
    )
}

#[tokio::test]
async fn nothing_is_allowed_and_nothing_is_created_until_it_is_set() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let read = settings::sign_in(&pool).await.unwrap();
    assert_eq!(read, SignInSettings::default());
    assert!(read.domains.is_empty() && !read.auto_create);
}

#[tokio::test]
async fn what_was_written_reads_back_and_the_default_leaves_no_row() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let set = SignInSettings {
        domains: vec!["b.com".to_owned(), "a.org".to_owned()],
        auto_create: true,
    };
    settings::set_sign_in(&pool, &set).await.unwrap();
    assert_eq!(settings::sign_in(&pool).await.unwrap(), set);
    assert_eq!(
        rows(&pool).await.unwrap(),
        ["board_layout", "signin_auto_create", "signin_domains"]
    );

    settings::set_sign_in(&pool, &SignInSettings::default())
        .await
        .unwrap();
    assert_eq!(
        settings::sign_in(&pool).await.unwrap(),
        SignInSettings::default()
    );
    assert_eq!(rows(&pool).await.unwrap(), ["board_layout"]);
}

#[tokio::test]
async fn the_switch_alone_and_the_domains_alone_are_kept_apart() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let only_domains = SignInSettings {
        domains: vec!["a.org".to_owned()],
        auto_create: false,
    };
    settings::set_sign_in(&pool, &only_domains).await.unwrap();
    assert_eq!(settings::sign_in(&pool).await.unwrap(), only_domains);
    let only_switch = SignInSettings {
        domains: vec![],
        auto_create: true,
    };
    settings::set_sign_in(&pool, &only_switch).await.unwrap();
    assert_eq!(settings::sign_in(&pool).await.unwrap(), only_switch);
}

#[tokio::test]
async fn a_row_edited_by_hand_reads_the_safe_way() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    // Anything but "on" is off, and the list is cleaned as the server cleans it.
    sqlx::query(
        "INSERT INTO app_settings (key, value) VALUES \
         ('signin_auto_create', 'yes'), ('signin_domains', ' A.com ,,b.org,')",
    )
    .execute(&pool)
    .await
    .unwrap();
    let read = settings::sign_in(&pool).await.unwrap();
    assert!(!read.auto_create);
    assert_eq!(read.domains, ["a.com", "b.org"]);
}
