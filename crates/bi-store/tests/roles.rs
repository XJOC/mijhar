//! The written roles repository, and giving a role to a user.

mod common;
mod role_common;

use bi_store::StoreError;
use bi_store::models::Role;
use bi_store::repos::roles::{self, CustomRole, RoleInput, RoleProject};
use bi_store::repos::{folders, sessions, users};
use role_common::{build, on, role, see};
use sqlx::SqlitePool;
use sqlx::types::chrono::{NaiveDate, NaiveTime};
use tempfile::TempDir;

/// Two projects with a folder each.
struct World {
    _dir: TempDir,
    pool: SqlitePool,
    sales: i64,
    hr: i64,
    s: i64,
    h: i64,
}

async fn world() -> common::TestResult<World> {
    let (dir, pool) = common::fresh_db().await?;
    let sales = common::project(&pool, "sales").await?.id;
    let hr = common::project(&pool, "hr").await?.id;
    let s = common::folder(&pool, sales, "S").await?.id;
    let h = common::folder(&pool, hr, "H").await?.id;
    Ok(World {
        _dir: dir,
        pool,
        sales,
        hr,
        s,
        h,
    })
}

fn named(name: &str) -> RoleInput {
    role(name, vec![], vec![])
}

async fn count(pool: &SqlitePool, table: &str) -> common::TestResult<i64> {
    let sql = format!("SELECT COUNT(*) FROM {table}");
    Ok(sqlx::query_scalar(sqlx::AssertSqlSafe(sql))
        .fetch_one(pool)
        .await?)
}

#[tokio::test]
async fn a_role_reads_back_with_its_rows_in_order_and_its_holders_counted() {
    let w = world().await.unwrap();
    let everything = RoleProject {
        all_folders: true,
        can_browse_tables: true,
        can_build: true,
        ..on(w.hr)
    };
    let input = role(
        "  المبيعات  ",
        vec![everything.clone(), on(w.sales)],
        vec![see(w.h), build(w.s)],
    );
    let created = roles::create(&w.pool, &input).await.unwrap();
    let expected = CustomRole {
        id: created.id,
        name: "المبيعات".to_owned(),
        users: 0,
        projects: vec![on(w.sales), everything],
        folders: vec![build(w.s), see(w.h)],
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
async fn the_list_is_by_name_with_each_role_holding_its_own_rows() {
    let w = world().await.unwrap();
    assert!(roles::list(&w.pool).await.unwrap().is_empty());
    for input in [
        role("beta", vec![on(w.hr)], vec![see(w.h)]),
        role("Alpha", vec![on(w.sales)], vec![build(w.s)]),
        named("gamma"),
    ] {
        roles::create(&w.pool, &input).await.unwrap();
    }
    let listed = roles::list(&w.pool).await.unwrap();
    let names: Vec<&str> = listed.iter().map(|r| r.name.as_str()).collect();
    assert_eq!(names, ["Alpha", "beta", "gamma"]);
    assert_eq!(listed[0].projects, vec![on(w.sales)]);
    assert_eq!(listed[0].folders, vec![build(w.s)]);
    assert_eq!(listed[1].projects, vec![on(w.hr)]);
    assert_eq!(listed[1].folders, vec![see(w.h)]);
    assert!(listed[2].projects.is_empty() && listed[2].folders.is_empty());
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
async fn rows_that_break_a_rule_are_refused_and_nothing_is_stored() {
    let w = world().await.unwrap();
    let builds_without_all = RoleProject {
        can_build: true,
        ..on(w.sales)
    };
    let refused = [
        named("   "),
        named(&"x".repeat(61)),
        role("r", vec![on(w.sales), on(w.sales)], vec![]),
        role("r", vec![on(w.sales)], vec![see(w.s), build(w.s)]),
        role("r", vec![builds_without_all], vec![]),
        role("r", vec![on(999)], vec![]),
        role("r", vec![on(w.sales)], vec![see(999)]),
        // A folder of a project the role has no row for.
        role("r", vec![on(w.sales)], vec![see(w.h)]),
        role("r", vec![], vec![see(w.s)]),
    ];
    for input in &refused {
        let result = roles::create(&w.pool, input).await;
        assert!(
            matches!(result, Err(StoreError::InvalidInput)),
            "{input:?}: {result:?}"
        );
    }
    for table in ["roles", "role_projects", "role_folders"] {
        assert_eq!(count(&w.pool, table).await.unwrap(), 0, "{table}");
    }
    // Sixty characters of any script fit.
    roles::create(&w.pool, &named(&"م".repeat(60)))
        .await
        .unwrap();
}

#[tokio::test]
async fn an_update_replaces_every_row_or_changes_nothing() {
    let w = world().await.unwrap();
    let before = role("Sales", vec![on(w.sales)], vec![see(w.s)]);
    let created = roles::create(&w.pool, &before).await.unwrap();

    let bad = role("Renamed", vec![on(w.sales)], vec![see(w.h)]);
    let refused = roles::update(&w.pool, created.id, &bad).await;
    assert!(matches!(refused, Err(StoreError::InvalidInput)));
    assert_eq!(roles::get(&w.pool, created.id).await.unwrap(), created);

    let after = role("People", vec![on(w.hr)], vec![build(w.h)]);
    let updated = roles::update(&w.pool, created.id, &after).await.unwrap();
    assert_eq!(updated.name, "People");
    assert_eq!(updated.projects, vec![on(w.hr)]);
    assert_eq!(updated.folders, vec![build(w.h)]);
    assert_eq!(count(&w.pool, "role_projects").await.unwrap(), 1);
    assert_eq!(count(&w.pool, "role_folders").await.unwrap(), 1);

    let missing = roles::update(&w.pool, 999, &named("x")).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
    let missing = roles::get(&w.pool, 999).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn a_role_with_a_holder_stays_even_when_they_are_disabled() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![on(w.sales)], vec![see(w.s)]);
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
    for table in ["roles", "role_projects", "role_folders"] {
        assert_eq!(count(&w.pool, table).await.unwrap(), 0, "{table}");
    }
    let missing = roles::delete(&w.pool, id).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn deleting_a_folder_takes_its_role_rows() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![on(w.sales)], vec![see(w.s)]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    folders::delete(&w.pool, w.s).await.unwrap();
    assert!(roles::get(&w.pool, id).await.unwrap().folders.is_empty());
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

/// Projects and folders beyond a role's limits, written in one statement each.
const MANY: &str = "
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 201)
    INSERT INTO projects (id, name, slug, env_url_key, db_name)
    SELECT 1000 + i, 'p', 'p' || i, 'P' || i, 'p' FROM n;
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 2001)
    INSERT INTO folders (id, project_id, name) SELECT 10000 + i, 1001, 'f' FROM n;";

#[tokio::test]
async fn one_role_holds_200_projects_and_2000_folders_at_most() {
    let w = world().await.unwrap();
    sqlx::raw_sql(MANY).execute(&w.pool).await.unwrap();
    let projects: Vec<RoleProject> = (1001..=1201).map(on).collect();
    let folders: Vec<_> = (10001..=12001).map(see).collect();

    let too_many = role("r", projects.clone(), vec![]);
    let refused = roles::create(&w.pool, &too_many).await;
    assert!(matches!(refused, Err(StoreError::InvalidInput)));
    let too_many = role("r", projects[..1].to_vec(), folders.clone());
    let refused = roles::create(&w.pool, &too_many).await;
    assert!(matches!(refused, Err(StoreError::InvalidInput)));

    let most = role("r", projects[..200].to_vec(), folders[..2000].to_vec());
    let created = roles::create(&w.pool, &most).await.unwrap();
    assert_eq!(created.projects.len(), 200);
    assert_eq!(created.folders.len(), 2000);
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
