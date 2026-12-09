//! What `permissions::for_user` finds for a person with their own grants, a
//! written role, both, or neither. What a folder grant reaches under it is
//! `rbac.rs`'s to say, and is tested there.

mod common;
mod role_common;

use bi_store::models::{DatabasePermission, FolderPermission, Role, UserPermissions};
use bi_store::repos::{permissions, roles, users};
use role_common::{build, role, see};
use sqlx::SqlitePool;
use tempfile::TempDir;

/// A project `sales` with folder `a` in it and `deep` under that, a project
/// `hr`, two databases, and a viewer with nothing.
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
    async fn own_folder(&self, folder_id: i64) -> common::TestResult<()> {
        permissions::grant_folder(&self.pool, self.user, folder_id).await?;
        Ok(())
    }

    async fn own_database(&self, project_id: i64) -> common::TestResult<()> {
        permissions::grant_database(&self.pool, self.user, project_id).await?;
        Ok(())
    }

    async fn assign(&self, role_id: Option<i64>) -> common::TestResult<()> {
        users::update(&self.pool, self.user, Role::Viewer, true, role_id).await?;
        Ok(())
    }

    /// What `for_user` should find: these folders and databases, building in
    /// the folders of `build_folders`.
    fn granted(&self, folders: &[i64], databases: &[i64], build: &[i64]) -> UserPermissions {
        let user_id = self.user;
        UserPermissions {
            folders: folders
                .iter()
                .map(|&folder_id| FolderPermission { user_id, folder_id })
                .collect(),
            databases: databases
                .iter()
                .map(|&project_id| DatabasePermission {
                    user_id,
                    project_id,
                })
                .collect(),
            build_folders: build.to_vec(),
        }
    }

    async fn effective(&self) -> common::TestResult<UserPermissions> {
        Ok(permissions::for_user(&self.pool, self.user).await?)
    }

    async fn own(&self) -> common::TestResult<UserPermissions> {
        Ok(permissions::own(&self.pool, self.user).await?)
    }
}

#[tokio::test]
async fn nobody_granted_anything_has_nothing() {
    let w = world().await.unwrap();
    assert_eq!(w.effective().await.unwrap(), w.granted(&[], &[], &[]));
}

#[tokio::test]
async fn own_grants_alone_are_what_they_were_and_build_nowhere() {
    let w = world().await.unwrap();
    w.own_folder(w.a).await.unwrap();
    w.own_database(w.store_db).await.unwrap();
    let expected = w.granted(&[w.a], &[w.store_db], &[]);
    assert_eq!(w.effective().await.unwrap(), expected);
    assert_eq!(w.own().await.unwrap(), expected);
}

#[tokio::test]
async fn a_role_alone_grants_its_rows_and_never_shows_as_the_persons_own() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![see(w.sales), build(w.hr)], &[w.people_db]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    w.assign(Some(id)).await.unwrap();

    assert_eq!(
        w.effective().await.unwrap(),
        w.granted(&[w.sales, w.hr], &[w.people_db], &[w.hr])
    );
    assert_eq!(w.own().await.unwrap(), w.granted(&[], &[], &[]));
}

#[tokio::test]
async fn both_sides_join_with_each_folder_and_database_once() {
    let w = world().await.unwrap();
    w.own_folder(w.sales).await.unwrap();
    w.own_folder(w.a).await.unwrap();
    w.own_database(w.store_db).await.unwrap();
    // The role builds in a folder the person only views, and views one of
    // their own folders again.
    let folders = vec![see(w.sales), build(w.a), see(w.hr)];
    let input = role("Sales", folders, &[w.store_db, w.people_db]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    w.assign(Some(id)).await.unwrap();

    assert_eq!(
        w.effective().await.unwrap(),
        w.granted(&[w.sales, w.a, w.hr], &[w.store_db, w.people_db], &[w.a])
    );
    assert_eq!(
        w.own().await.unwrap(),
        w.granted(&[w.sales, w.a], &[w.store_db], &[])
    );
}

#[tokio::test]
async fn viewing_a_folder_and_building_under_it_stay_two_grants() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![see(w.sales), build(w.deep)], &[]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    w.assign(Some(id)).await.unwrap();
    // Building in `deep` does not climb to the folder above it.
    assert_eq!(
        w.effective().await.unwrap(),
        w.granted(&[w.sales, w.deep], &[], &[w.deep])
    );

    // The same when the person's own grant is the one above.
    let w = world().await.unwrap();
    w.own_folder(w.sales).await.unwrap();
    let input = role("Sales", vec![build(w.a)], &[]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    w.assign(Some(id)).await.unwrap();
    assert_eq!(
        w.effective().await.unwrap(),
        w.granted(&[w.sales, w.a], &[], &[w.a])
    );
}

#[tokio::test]
async fn a_change_of_role_shows_in_the_next_read() {
    let w = world().await.unwrap();
    let viewing = role("Sales", vec![see(w.a)], &[w.store_db]);
    let sales = roles::create(&w.pool, &viewing).await.unwrap().id;
    w.assign(Some(sales)).await.unwrap();
    assert!(w.effective().await.unwrap().build_folders.is_empty());

    let building = role("Sales", vec![build(w.deep)], &[]);
    roles::update(&w.pool, sales, &building).await.unwrap();
    assert_eq!(
        w.effective().await.unwrap(),
        w.granted(&[w.deep], &[], &[w.deep])
    );

    let other = role("HR", vec![see(w.hr)], &[w.people_db]);
    let hr = roles::create(&w.pool, &other).await.unwrap().id;
    w.assign(Some(hr)).await.unwrap();
    assert_eq!(
        w.effective().await.unwrap(),
        w.granted(&[w.hr], &[w.people_db], &[])
    );

    w.assign(None).await.unwrap();
    assert_eq!(w.effective().await.unwrap(), w.granted(&[], &[], &[]));
}

#[tokio::test]
async fn a_role_reaches_its_holders_only() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![build(w.a)], &[w.store_db]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    let other = common::viewer(&w.pool, "other@x.com").await.unwrap().id;
    users::update(&w.pool, other, Role::Viewer, true, Some(id))
        .await
        .unwrap();
    assert_eq!(w.effective().await.unwrap(), w.granted(&[], &[], &[]));
}
