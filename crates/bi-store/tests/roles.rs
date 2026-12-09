//! The written roles repository, and giving a role to a user.

mod common;
mod role_common;

use bi_store::StoreError;
use bi_store::models::Role;
use bi_store::repos::roles::{self, RoleFolder, RoleGrants, RoleInput, WrittenRole};
use bi_store::repos::{folders, projects, sessions, users};
use role_common::{build, grants, role, see};
use sqlx::SqlitePool;
use sqlx::types::chrono::{NaiveDate, NaiveTime};
use tempfile::TempDir;

/// Two databases, and two projects (root folders) with nothing to do with them.
struct World {
    _dir: TempDir,
    pool: SqlitePool,
    sales_db: i64,
    hr_db: i64,
    s: i64,
    h: i64,
}

async fn world() -> common::TestResult<World> {
    let (dir, pool) = common::fresh_db().await?;
    let sales_db = common::project(&pool, "sales").await?.id;
    let hr_db = common::project(&pool, "hr").await?.id;
    let s = common::folder(&pool, "S").await?.id;
    let h = common::folder(&pool, "H").await?.id;
    Ok(World {
        _dir: dir,
        pool,
        sales_db,
        hr_db,
        s,
        h,
    })
}

fn named(name: &str) -> RoleInput {
    role(name, vec![], &[])
}

async fn count(pool: &SqlitePool, table: &str) -> common::TestResult<i64> {
    let sql = format!("SELECT COUNT(*) FROM {table}");
    Ok(sqlx::query_scalar(sqlx::AssertSqlSafe(sql))
        .fetch_one(pool)
        .await?)
}

#[tokio::test]
async fn a_role_reads_back_with_its_grants_in_order_and_its_holders_counted() {
    let w = world().await.unwrap();
    let input = role(
        "  المبيعات  ",
        vec![build(w.h), see(w.s)],
        &[w.hr_db, w.sales_db],
    );
    let created = roles::create(&w.pool, &input).await.unwrap();
    let expected = WrittenRole {
        id: created.id,
        name: "المبيعات".to_owned(),
        users: 0,
        grants: grants(vec![see(w.s), build(w.h)], &[w.sales_db, w.hr_db]),
    };
    assert_eq!(created, expected);
    assert_eq!(roles::get(&w.pool, created.id).await.unwrap(), expected);

    for email in ["a@x.com", "b@x.com"] {
        users::create_with_role(&w.pool, email, "", Role::Viewer, Some(created.id))
            .await
            .unwrap();
    }
    common::viewer(&w.pool, "c@x.com").await.unwrap();
    assert_eq!(roles::get(&w.pool, created.id).await.unwrap().users, 2);
}

#[tokio::test]
async fn the_list_is_by_name_with_each_role_holding_its_own_grants() {
    let w = world().await.unwrap();
    assert!(roles::list(&w.pool).await.unwrap().is_empty());
    for input in [
        role("beta", vec![see(w.h)], &[w.hr_db]),
        role("Alpha", vec![build(w.s)], &[]),
        named("gamma"),
        role("delta", vec![], &[w.sales_db]),
    ] {
        roles::create(&w.pool, &input).await.unwrap();
    }
    let listed = roles::list(&w.pool).await.unwrap();
    let read: Vec<(&str, &RoleGrants)> = listed
        .iter()
        .map(|r| (r.name.as_str(), &r.grants))
        .collect();
    assert_eq!(
        read,
        [
            ("Alpha", &grants(vec![build(w.s)], &[])),
            ("beta", &grants(vec![see(w.h)], &[w.hr_db])),
            ("delta", &grants(vec![], &[w.sales_db])),
            ("gamma", &RoleGrants::default()),
        ]
    );
}

#[tokio::test]
async fn one_roles_grants_read_alone() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![build(w.s)], &[w.sales_db]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    let other = role("HR", vec![see(w.h)], &[w.hr_db]);
    roles::create(&w.pool, &other).await.unwrap();
    assert_eq!(roles::grants(&w.pool, id).await.unwrap(), input.grants);
    assert_eq!(
        roles::grants(&w.pool, 999).await.unwrap(),
        RoleGrants::default()
    );
}

#[tokio::test]
async fn a_name_is_taken_in_any_case() {
    let w = world().await.unwrap();
    let sales = roles::create(&w.pool, &named("Sales")).await.unwrap();
    let other = roles::create(&w.pool, &named("HR")).await.unwrap();
    let again = roles::create(&w.pool, &named(" sALES ")).await;
    assert!(matches!(again, Err(StoreError::Conflict)));
    let taken = roles::update(&w.pool, other.id, &named("SALES")).await;
    assert!(matches!(taken, Err(StoreError::Conflict)));
    // Its own name in another case is not a conflict.
    let renamed = roles::update(&w.pool, sales.id, &named("SALES"))
        .await
        .unwrap();
    assert_eq!(renamed.name, "SALES");
}

#[tokio::test]
async fn the_names_of_the_built_in_roles_are_taken() {
    let w = world().await.unwrap();
    let id = roles::create(&w.pool, &named("Sales")).await.unwrap().id;
    for name in ["مدير", "مشاهد", "admin", "viewer", " Admin ", "VIEWER"] {
        let made = roles::create(&w.pool, &named(name)).await;
        assert!(
            matches!(made, Err(StoreError::Conflict)),
            "{name}: {made:?}"
        );
        let renamed = roles::update(&w.pool, id, &named(name)).await;
        assert!(matches!(renamed, Err(StoreError::Conflict)), "{name}");
    }
    assert_eq!(count(&w.pool, "roles").await.unwrap(), 1);
    // A longer name that holds one of them is its own name.
    roles::create(&w.pool, &named("مدير المبيعات"))
        .await
        .unwrap();
}

#[tokio::test]
async fn values_that_break_a_rule_are_refused_and_nothing_is_stored() {
    let w = world().await.unwrap();
    let refused = [
        named("   "),
        named(&"x".repeat(61)),
        role("r", vec![see(w.s), build(w.s)], &[]),
        role("r", vec![], &[w.sales_db, w.sales_db]),
        role("r", vec![see(w.s), see(999)], &[]),
        // The folders are written first, and must go when a database fails.
        role("r", vec![see(w.s)], &[999]),
    ];
    for input in &refused {
        let result = roles::create(&w.pool, input).await;
        assert!(
            matches!(result, Err(StoreError::InvalidInput)),
            "{input:?}: {result:?}"
        );
    }
    for table in ["roles", "role_folders", "role_projects"] {
        assert_eq!(count(&w.pool, table).await.unwrap(), 0, "{table}");
    }
    // Sixty characters of any script fit.
    roles::create(&w.pool, &named(&"م".repeat(60)))
        .await
        .unwrap();
}

#[tokio::test]
async fn an_update_replaces_every_grant_or_changes_nothing() {
    let w = world().await.unwrap();
    let before = role("Sales", vec![see(w.s)], &[w.sales_db]);
    let created = roles::create(&w.pool, &before).await.unwrap();

    let bad = role("Renamed", vec![see(w.h)], &[999]);
    let refused = roles::update(&w.pool, created.id, &bad).await;
    assert!(matches!(refused, Err(StoreError::InvalidInput)));
    assert_eq!(roles::get(&w.pool, created.id).await.unwrap(), created);

    let after = role("People", vec![build(w.h)], &[w.hr_db]);
    let updated = roles::update(&w.pool, created.id, &after).await.unwrap();
    assert_eq!(updated.name, "People");
    assert_eq!(updated.grants, after.grants);
    assert_eq!(count(&w.pool, "role_folders").await.unwrap(), 1);
    assert_eq!(count(&w.pool, "role_projects").await.unwrap(), 1);

    let missing = roles::update(&w.pool, 999, &named("x")).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
    let missing = roles::get(&w.pool, 999).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn a_role_with_a_holder_stays_even_when_they_are_disabled() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![see(w.s)], &[w.sales_db]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    let user = users::create_with_role(&w.pool, "v@x.com", "", Role::Viewer, Some(id))
        .await
        .unwrap();
    users::update(&w.pool, user.id, Role::Viewer, false, Some(id))
        .await
        .unwrap();

    let held = roles::delete(&w.pool, id).await;
    assert!(matches!(held, Err(StoreError::RoleInUse)), "{held:?}");
    assert_eq!(held.unwrap_err().code(), "role_in_use");

    users::update(&w.pool, user.id, Role::Viewer, false, None)
        .await
        .unwrap();
    roles::delete(&w.pool, id).await.unwrap();
    for table in ["roles", "role_folders", "role_projects"] {
        assert_eq!(count(&w.pool, table).await.unwrap(), 0, "{table}");
    }
    let missing = roles::delete(&w.pool, id).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn deleting_a_folder_or_a_database_takes_its_role_rows() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![see(w.s)], &[w.sales_db]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    folders::delete(&w.pool, w.s).await.unwrap();
    projects::delete(&w.pool, w.sales_db).await.unwrap();
    assert_eq!(
        roles::get(&w.pool, id).await.unwrap().grants,
        RoleGrants::default()
    );
}

#[tokio::test]
async fn a_user_takes_a_role_with_the_rest_of_the_change() {
    let w = world().await.unwrap();
    let id = roles::create(&w.pool, &named("Sales")).await.unwrap().id;
    for (role, role_id) in [(Role::Admin, Some(id)), (Role::Viewer, Some(999))] {
        let made = users::create_with_role(&w.pool, "new@x.com", "", role, role_id).await;
        assert!(matches!(made, Err(StoreError::InvalidInput)), "{made:?}");
    }
    let user = common::viewer(&w.pool, "v@x.com").await.unwrap();
    assert_eq!(user.role_id, None);

    let given = users::update(&w.pool, user.id, Role::Viewer, true, Some(id))
        .await
        .unwrap();
    assert_eq!(given.role_id, Some(id));

    // A refused change leaves the whole user as before.
    for (role, role_id) in [(Role::Admin, Some(id)), (Role::Viewer, Some(999))] {
        let changed = users::update(&w.pool, user.id, role, false, role_id).await;
        assert!(
            matches!(changed, Err(StoreError::InvalidInput)),
            "{changed:?}"
        );
    }
    assert_eq!(users::get(&w.pool, user.id).await.unwrap(), given);

    // A session carries the written role with its user.
    let later = NaiveDate::from_ymd_opt(2999, 1, 1).unwrap();
    sessions::create(&w.pool, "s", user.id, later.and_time(NaiveTime::MIN))
        .await
        .unwrap();
    let session = sessions::find_active(&w.pool, "s").await.unwrap().unwrap();
    assert_eq!(session.user.role_id, Some(id));

    let promoted = users::update(&w.pool, user.id, Role::Admin, true, None)
        .await
        .unwrap();
    assert_eq!((promoted.role, promoted.role_id), (Role::Admin, None));
}

/// Folders and databases beyond a role's limits, in one statement each.
const MANY: &str = "
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 2001)
    INSERT INTO folders (id, name) SELECT 10000 + i, 'f' FROM n;
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 201)
    INSERT INTO projects (id, name, slug, env_url_key, db_name)
    SELECT 1000 + i, 'p', 'p' || i, 'P' || i, 'p' FROM n;";

#[tokio::test]
async fn one_role_holds_2000_folders_and_200_databases_at_most() {
    let w = world().await.unwrap();
    sqlx::raw_sql(MANY).execute(&w.pool).await.unwrap();
    let folders: Vec<RoleFolder> = (10001..=12001).map(see).collect();
    let databases: Vec<i64> = (1001..=1201).collect();

    for too_many in [
        role("r", folders.clone(), &[]),
        role("r", vec![], &databases),
    ] {
        let refused = roles::create(&w.pool, &too_many).await;
        assert!(matches!(refused, Err(StoreError::InvalidInput)));
    }

    let most = role("r", folders[..2000].to_vec(), &databases[..200]);
    let created = roles::create(&w.pool, &most).await.unwrap();
    assert_eq!(created.grants, most.grants);
}

#[tokio::test]
async fn the_instance_holds_100_roles_at_most() {
    let w = world().await.unwrap();
    let mut last = 0;
    for number in 0..100 {
        let name = format!("role {number}");
        last = roles::create(&w.pool, &named(&name)).await.unwrap().id;
    }
    let refused = roles::create(&w.pool, &named("one more")).await;
    assert!(matches!(refused, Err(StoreError::InvalidInput)));
    // A full list can still be edited, and a deleted role makes room.
    roles::update(&w.pool, last, &named("renamed"))
        .await
        .unwrap();
    roles::delete(&w.pool, last).await.unwrap();
    roles::create(&w.pool, &named("one more")).await.unwrap();
    assert_eq!(roles::list(&w.pool).await.unwrap().len(), 100);
}
