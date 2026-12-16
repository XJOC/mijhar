//! What `permissions::for_user` finds for a person through the one role they
//! hold. What a folder grant reaches under it is `rbac.rs`'s to say, and is
//! tested there.

mod common;
mod role_common;

use bi_store::models::{DatabaseGrant, UserPermissions};
use bi_store::repos::{folders, permissions, projects, roles, users};
use role_common::{build, role, see};
use sqlx::SqlitePool;
use tempfile::TempDir;

/// A project `sales` with folder `a` in it and `deep` under that, a project
/// `hr`, two databases, and a viewer on the empty role.
struct World {
    _dir: TempDir,
    pool: SqlitePool,
    user: i64,
    sales: i64,
    a: i64,
    deep: i64,
    hr: i64,
    store_db: i64,
    people_db: i64,
}

async fn world() -> common::TestResult<World> {
    let (dir, pool) = common::fresh_db().await?;
    let user = common::viewer(&pool, "v@x.com").await?.id;
    let sales = common::folder(&pool, "sales").await?.id;
    let a = common::subfolder(&pool, sales, "A").await?.id;
    let deep = common::subfolder(&pool, a, "deep").await?.id;
    let hr = common::folder(&pool, "hr").await?.id;
    let store_db = common::project(&pool, "store").await?.id;
    let people_db = common::project(&pool, "people").await?.id;
    Ok(World {
        _dir: dir,
        pool,
        user,
        sales,
        a,
        deep,
        hr,
        store_db,
        people_db,
    })
}

impl World {
    async fn assign(&self, role_id: i64) -> common::TestResult<()> {
        users::update(&self.pool, self.user, role_id, true).await?;
        Ok(())
    }

    /// What `for_user` should find: these folders, these databases, each on,
    /// and building in the folders of `build`.
    fn granted(&self, folders: &[i64], databases: &[i64], build: &[i64]) -> UserPermissions {
        UserPermissions {
            folders: folders.to_vec(),
            field_sources: Default::default(),
            databases: databases
                .iter()
                .map(|&project_id| DatabaseGrant {
                    builder_only: false,
                    project_id,
                    is_active: true,
                })
                .collect(),
            build_folders: build.to_vec(),
        }
    }

    async fn effective(&self) -> common::TestResult<UserPermissions> {
        Ok(permissions::for_user(&self.pool, self.user).await?)
    }
}

#[tokio::test]
async fn nobody_granted_anything_has_nothing() {
    let w = world().await.unwrap();
    assert_eq!(w.effective().await.unwrap(), w.granted(&[], &[], &[]));
}

#[tokio::test]
async fn a_role_grants_its_rows_each_once() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![see(w.sales), build(w.hr)], &[w.people_db]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    w.assign(id).await.unwrap();

    assert_eq!(
        w.effective().await.unwrap(),
        w.granted(&[w.sales, w.hr], &[w.people_db], &[w.hr])
    );
}

#[tokio::test]
async fn viewing_a_folder_and_building_under_it_stay_two_grants() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![see(w.sales), build(w.deep)], &[]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    w.assign(id).await.unwrap();
    // Building in `deep` does not climb to the folder above it.
    assert_eq!(
        w.effective().await.unwrap(),
        w.granted(&[w.sales, w.deep], &[], &[w.deep])
    );
}

#[tokio::test]
async fn a_change_of_role_shows_in_the_next_read() {
    let w = world().await.unwrap();
    let viewing = role("Sales", vec![see(w.a)], &[w.store_db]);
    let sales = roles::create(&w.pool, &viewing).await.unwrap().id;
    w.assign(sales).await.unwrap();
    assert!(w.effective().await.unwrap().build_folders.is_empty());

    let building = role("Sales", vec![build(w.deep)], &[]);
    roles::update(&w.pool, sales, &building).await.unwrap();
    assert_eq!(
        w.effective().await.unwrap(),
        w.granted(&[w.deep], &[], &[w.deep])
    );

    let other = role("HR", vec![see(w.hr)], &[w.people_db]);
    let hr = roles::create(&w.pool, &other).await.unwrap().id;
    w.assign(hr).await.unwrap();
    assert_eq!(
        w.effective().await.unwrap(),
        w.granted(&[w.hr], &[w.people_db], &[])
    );

    let empty = common::role_id(&w.pool, "مشاهد").await.unwrap();
    w.assign(empty).await.unwrap();
    assert_eq!(w.effective().await.unwrap(), w.granted(&[], &[], &[]));
}

#[tokio::test]
async fn a_role_reaches_its_holders_only() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![build(w.a)], &[w.store_db]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    users::create(&w.pool, "other@x.com", "", id).await.unwrap();
    assert_eq!(w.effective().await.unwrap(), w.granted(&[], &[], &[]));
}

/// A database that is off is still granted: who may use it is `rbac`'s to say.
#[tokio::test]
async fn a_grant_says_whether_its_database_is_on() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![], &[w.store_db]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    w.assign(id).await.unwrap();
    let mut off = common::project_input("store");
    off.is_active = false;
    projects::update(&w.pool, w.store_db, &off).await.unwrap();
    assert_eq!(
        w.effective().await.unwrap().databases,
        [DatabaseGrant {
            builder_only: false,
            project_id: w.store_db,
            is_active: false,
        }]
    );
}

#[tokio::test]
async fn deleting_a_folder_or_a_database_takes_it_from_its_holders() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![see(w.hr)], &[w.people_db]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    w.assign(id).await.unwrap();
    folders::delete(&w.pool, w.hr).await.unwrap();
    projects::delete(&w.pool, w.people_db).await.unwrap();
    assert_eq!(w.effective().await.unwrap(), w.granted(&[], &[], &[]));
}

#[tokio::test]
async fn the_authoring_level_is_independent_per_database_and_changes_with_the_role() {
    let w = world().await.unwrap();
    let mut input = role("Analysis", vec![build(w.sales)], &[w.store_db, w.people_db]);
    input.grants.databases[0].builder_only = true;
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    w.assign(id).await.unwrap();
    assert_eq!(roles::get(&w.pool, id).await.unwrap().grants, input.grants);
    let mut expected = w.granted(&[w.sales], &[w.store_db, w.people_db], &[w.sales]);
    expected.databases[0].builder_only = true;
    assert_eq!(w.effective().await.unwrap(), expected);
    input.grants.databases[0].builder_only = false;
    roles::update(&w.pool, id, &input).await.unwrap();
    assert_eq!(
        w.effective().await.unwrap(),
        w.granted(&[w.sales], &[w.store_db, w.people_db], &[w.sales])
    );
}
