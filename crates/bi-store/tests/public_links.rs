mod common;

use bi_store::StoreError;
use bi_store::json_fields::PublicFilters;
use bi_store::models::Role;
use bi_store::repos::public_links::{self, MAX_PER_DASHBOARD, MAX_TOTAL, PublicLinkListing};
use bi_store::repos::{dashboards, users};
use sqlx::SqlitePool;

fn hash(n: i64) -> String {
    format!("{n:064x}")
}

fn filters(city: &str) -> PublicFilters {
    PublicFilters([("city".to_owned(), vec![city.to_owned()])].into())
}

/// A user and a dashboard in a folder of a project named "Project alpha".
async fn seed(pool: &SqlitePool) -> common::TestResult<(i64, i64)> {
    let user = users::create(pool, "admin@x.com", "Maker", Role::Admin).await?;
    let project = common::project(pool, "alpha").await?;
    let folder = common::folder(pool, project.id, "Sales").await?;
    let dashboard = common::dashboard(pool, folder.id).await?;
    Ok((user.id, dashboard))
}

async fn make(
    pool: &SqlitePool,
    dashboard: i64,
    n: i64,
    user: i64,
) -> common::TestResult<Option<PublicLinkListing>> {
    let none = PublicFilters::default();
    Ok(public_links::create(pool, dashboard, &hash(n), &none, user).await?)
}

#[tokio::test]
async fn a_link_is_listed_with_the_names_of_what_it_opens_and_who_made_it() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    let made = public_links::create(&pool, dashboard, &hash(1), &filters("Riyadh"), user)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(
        (
            made.dashboard_title.as_str(),
            made.folder_name.as_str(),
            made.project_name.as_str(),
            made.created_by_name.as_str()
        ),
        ("d", "Sales", "Project alpha", "Maker")
    );
    assert_eq!(made.filters, filters("Riyadh"));
    assert_eq!(made.last_opened_at, None);

    let listed = public_links::list(&pool, None).await.unwrap();
    assert_eq!(listed, [made]);
}

#[tokio::test]
async fn the_list_is_newest_first_and_can_be_narrowed_to_one_dashboard() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, first) = seed(&pool).await.unwrap();
    let folder = common::folder(&pool, 1, "Other").await.unwrap();
    let second = common::dashboard(&pool, folder.id).await.unwrap();
    for (n, dashboard) in [(1, first), (2, second), (3, first)] {
        assert!(make(&pool, dashboard, n, user).await.unwrap().is_some());
    }
    let ids = |list: Vec<PublicLinkListing>| -> Vec<i64> {
        list.into_iter().map(|link| link.id).collect()
    };
    let all = public_links::list(&pool, None).await.unwrap();
    assert_eq!(ids(all), [3, 2, 1]);
    let one = public_links::list(&pool, Some(first)).await.unwrap();
    assert_eq!(ids(one), [3, 1]);
    assert!(
        public_links::list(&pool, Some(999))
            .await
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn the_twenty_first_link_of_a_dashboard_is_refused_and_another_dashboard_is_not() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    for n in 0..MAX_PER_DASHBOARD {
        assert!(
            make(&pool, dashboard, n, user).await.unwrap().is_some(),
            "link {n}"
        );
    }
    assert!(make(&pool, dashboard, 99, user).await.unwrap().is_none());

    let folder = common::folder(&pool, 1, "Other").await.unwrap();
    let other = common::dashboard(&pool, folder.id).await.unwrap();
    assert!(make(&pool, other, 99, user).await.unwrap().is_some());
}

#[tokio::test]
async fn the_two_hundred_and_first_link_of_the_instance_is_refused() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, first) = seed(&pool).await.unwrap();
    let mut dashboard = first;
    for n in 0..MAX_TOTAL {
        if n % MAX_PER_DASHBOARD == 0 && n > 0 {
            let folder = common::folder(&pool, 1, &format!("F{n}")).await.unwrap();
            dashboard = common::dashboard(&pool, folder.id).await.unwrap();
        }
        assert!(
            make(&pool, dashboard, n, user).await.unwrap().is_some(),
            "link {n}"
        );
    }
    let folder = common::folder(&pool, 1, "Last").await.unwrap();
    let fresh = common::dashboard(&pool, folder.id).await.unwrap();
    assert!(make(&pool, fresh, 999, user).await.unwrap().is_none());
}

/// Two requests that both read "19 links" must not both write the 20th.
#[tokio::test]
async fn requests_at_once_cannot_pass_the_limit() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    let tasks: Vec<_> = (0..40)
        .map(|n| {
            let pool = pool.clone();
            tokio::spawn(async move { make(&pool, dashboard, n, user).await.unwrap() })
        })
        .collect();
    let mut made = 0;
    for task in tasks {
        if task.await.unwrap().is_some() {
            made += 1;
        }
    }
    assert_eq!(made, MAX_PER_DASHBOARD);
    let stored = public_links::list(&pool, Some(dashboard)).await.unwrap();
    assert_eq!(i64::try_from(stored.len()).unwrap(), MAX_PER_DASHBOARD);
}

#[tokio::test]
async fn a_missing_dashboard_is_not_found_and_a_repeated_hash_is_a_conflict() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    let none = PublicFilters::default();
    let missing = public_links::create(&pool, 999, &hash(1), &none, user).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
    assert!(make(&pool, dashboard, 1, user).await.unwrap().is_some());
    let again = public_links::create(&pool, dashboard, &hash(1), &none, user).await;
    assert!(matches!(again, Err(StoreError::Conflict)));
}

#[tokio::test]
async fn a_link_is_found_by_its_hash_alone_and_deleting_it_ends_that() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    let made = public_links::create(&pool, dashboard, &hash(7), &filters("Jeddah"), user)
        .await
        .unwrap()
        .unwrap();
    let unknown = public_links::find_by_hash(&pool, &hash(8)).await.unwrap();
    assert!(unknown.is_none());
    let found = public_links::find_by_hash(&pool, &hash(7))
        .await
        .unwrap()
        .unwrap();
    assert_eq!(
        (
            found.id,
            found.dashboard_id,
            found.filters,
            found.created_by
        ),
        (made.id, dashboard, filters("Jeddah"), user)
    );

    public_links::delete(&pool, made.id).await.unwrap();
    let gone = public_links::find_by_hash(&pool, &hash(7)).await.unwrap();
    assert!(gone.is_none());
    assert!(matches!(
        public_links::delete(&pool, made.id).await,
        Err(StoreError::NotFound)
    ));
}

#[tokio::test]
async fn deleting_the_dashboard_deletes_its_links() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    assert!(make(&pool, dashboard, 1, user).await.unwrap().is_some());
    dashboards::delete(&pool, dashboard).await.unwrap();
    assert!(public_links::list(&pool, None).await.unwrap().is_empty());
}

async fn opened_at(pool: &SqlitePool, id: i64) -> common::TestResult<Option<String>> {
    Ok(
        sqlx::query_scalar("SELECT last_opened_at FROM public_links WHERE id = ?")
            .bind(id)
            .fetch_one(pool)
            .await?,
    )
}

#[tokio::test]
async fn last_opened_is_written_once_in_ten_minutes() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    let made = make(&pool, dashboard, 1, user).await.unwrap().unwrap();
    assert_eq!(opened_at(&pool, made.id).await.unwrap(), None);

    public_links::touch_opened(&pool, made.id).await.unwrap();
    assert!(opened_at(&pool, made.id).await.unwrap().is_some());

    // Nine minutes old: left alone. Eleven: written again.
    for (age, rewritten) in [(9, false), (11, true)] {
        sqlx::query("UPDATE public_links SET last_opened_at = datetime('now', ?) WHERE id = ?")
            .bind(format!("-{age} minutes"))
            .bind(made.id)
            .execute(&pool)
            .await
            .unwrap();
        let before = opened_at(&pool, made.id).await.unwrap().unwrap();
        public_links::touch_opened(&pool, made.id).await.unwrap();
        let after = opened_at(&pool, made.id).await.unwrap().unwrap();
        assert_eq!(before != after, rewritten, "{age} minutes old");
    }
}

#[tokio::test]
async fn debug_does_not_print_the_hash() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    let secret = hash(0xabc);
    public_links::create(&pool, dashboard, &secret, &PublicFilters::default(), user)
        .await
        .unwrap();
    let found = public_links::find_by_hash(&pool, &secret)
        .await
        .unwrap()
        .unwrap();
    let printed = format!("{found:?}");
    assert!(!printed.contains(&secret), "{printed}");
    assert!(printed.contains("<redacted>"));
}

#[tokio::test]
async fn stored_filters_that_do_not_fit_the_type_fail_to_read() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    assert!(make(&pool, dashboard, 1, user).await.unwrap().is_some());
    for bad in [r#"{"city":"Riyadh"}"#, r#"["a"]"#, r#"{"city":[1]}"#] {
        sqlx::query("UPDATE public_links SET filters_json = ?")
            .bind(bad)
            .execute(&pool)
            .await
            .unwrap();
        let read = public_links::find_by_hash(&pool, &hash(1)).await;
        assert!(read.is_err(), "{bad}");
    }
}
