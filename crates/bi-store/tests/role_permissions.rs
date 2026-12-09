//! What `permissions::for_user` finds for a person with their own grants, a
//! written role, both, or neither.

mod common;
mod role_common;

use bi_store::models::{FolderPermission, ProjectPermission, Role, UserPermissions};
use bi_store::repos::roles::{self, RoleProject};
use bi_store::repos::{permissions, users};
use role_common::{build, on, role, see};
use sqlx::SqlitePool;
use tempfile::TempDir;

/// Two projects, two folders in the first and one in the second, and a viewer
/// with nothing.
struct World {
    _dir: TempDir,
    pool: SqlitePool,
    user: i64,
    sales: i64,
    hr: i64,
    a: i64,
    b: i64,
    h: i64,
}

async fn world() -> common::TestResult<World> {
    let (dir, pool) = common::fresh_db().await?;
    let user = common::viewer(&pool, "v@x.com").await?.id;
    let sales = common::project(&pool, "sales").await?.id;
    let hr = common::project(&pool, "hr").await?.id;
    let a = common::folder(&pool, sales, "A").await?.id;
    let b = common::folder(&pool, sales, "B").await?.id;
    let h = common::folder(&pool, hr, "H").await?.id;
    Ok(World {
        _dir: dir,
        pool,
        user,
        sales,
        hr,
        a,
        b,
        h,
    })
}

impl World {
    async fn own_project(
        &self,
        project_id: i64,
        all: bool,
        browse: bool,
    ) -> common::TestResult<()> {
        let grant = self.grant(project_id, all, browse);
        permissions::grant_project(&self.pool, &grant).await?;
        Ok(())
    }

    async fn own_folder(&self, folder_id: i64) -> common::TestResult<()> {
        permissions::grant_folder(&self.pool, self.user, folder_id).await?;
        Ok(())
    }

    async fn assign(&self, role_id: Option<i64>) -> common::TestResult<()> {
        users::update(&self.pool, self.user, Role::Viewer, true, role_id).await?;
        Ok(())
    }

    fn grant(&self, project_id: i64, all_folders: bool, browse: bool) -> ProjectPermission {
        ProjectPermission {
            user_id: self.user,
            project_id,
            all_folders,
            can_browse_tables: browse,
        }
    }

    fn folder(&self, folder_id: i64, project_id: i64) -> FolderPermission {
        FolderPermission {
            user_id: self.user,
            folder_id,
            project_id,
        }
    }

    async fn effective(&self) -> common::TestResult<UserPermissions> {
        Ok(permissions::for_user(&self.pool, self.user).await?)
    }
}

fn nothing() -> UserPermissions {
    UserPermissions {
        projects: Vec::new(),
        folders: Vec::new(),
        build_projects: Vec::new(),
        build_folders: Vec::new(),
    }
}

fn browses(project_id: i64) -> RoleProject {
    RoleProject {
        can_browse_tables: true,
        ..on(project_id)
    }
}

#[tokio::test]
async fn nobody_granted_anything_has_nothing() {
    let w = world().await.unwrap();
    assert_eq!(w.effective().await.unwrap(), nothing());
}

#[tokio::test]
async fn own_grants_alone_are_what_they_were_and_build_nowhere() {
    let w = world().await.unwrap();
    w.own_project(w.sales, false, true).await.unwrap();
    w.own_folder(w.a).await.unwrap();
    let expected = UserPermissions {
        projects: vec![w.grant(w.sales, false, true)],
        folders: vec![w.folder(w.a, w.sales)],
        ..nothing()
    };
    assert_eq!(w.effective().await.unwrap(), expected);
    assert_eq!(permissions::own(&w.pool, w.user).await.unwrap(), expected);
}

#[tokio::test]
async fn a_role_alone_grants_its_rows_and_never_shows_as_the_persons_own() {
    let w = world().await.unwrap();
    let hr_builds_all = RoleProject {
        all_folders: true,
        can_build: true,
        ..on(w.hr)
    };
    let input = role(
        "Sales",
        vec![browses(w.sales), hr_builds_all],
        vec![build(w.a), see(w.b)],
    );
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    w.assign(Some(id)).await.unwrap();

    assert_eq!(
        w.effective().await.unwrap(),
        UserPermissions {
            projects: vec![w.grant(w.sales, false, true), w.grant(w.hr, true, false)],
            folders: vec![w.folder(w.a, w.sales), w.folder(w.b, w.sales)],
            build_projects: vec![w.hr],
            build_folders: vec![w.a],
        }
    );
    assert_eq!(permissions::own(&w.pool, w.user).await.unwrap(), nothing());
}

#[tokio::test]
async fn both_sides_join_with_or_for_each_project_and_folder() {
    let w = world().await.unwrap();
    // Own: every folder of sales without browsing, and folder H of hr.
    w.own_project(w.sales, true, false).await.unwrap();
    w.own_folder(w.a).await.unwrap();
    w.own_project(w.hr, false, false).await.unwrap();
    w.own_folder(w.h).await.unwrap();
    // Role: browsing sales, and building in A, which the person also sees.
    let input = role("Sales", vec![browses(w.sales)], vec![build(w.a), see(w.b)]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    w.assign(Some(id)).await.unwrap();

    assert_eq!(
        w.effective().await.unwrap(),
        UserPermissions {
            projects: vec![w.grant(w.sales, true, true), w.grant(w.hr, false, false)],
            folders: vec![
                w.folder(w.a, w.sales),
                w.folder(w.b, w.sales),
                w.folder(w.h, w.hr)
            ],
            build_projects: vec![],
            build_folders: vec![w.a],
        }
    );
}

#[tokio::test]
async fn building_everywhere_from_the_role_joins_a_folder_of_the_persons_own() {
    let w = world().await.unwrap();
    w.own_project(w.sales, false, true).await.unwrap();
    w.own_folder(w.a).await.unwrap();
    let builder = RoleProject {
        all_folders: true,
        can_build: true,
        ..on(w.sales)
    };
    let input = role("Builder", vec![builder], vec![]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    w.assign(Some(id)).await.unwrap();

    assert_eq!(
        w.effective().await.unwrap(),
        UserPermissions {
            projects: vec![w.grant(w.sales, true, true)],
            folders: vec![w.folder(w.a, w.sales)],
            build_projects: vec![w.sales],
            build_folders: vec![],
        }
    );
}

#[tokio::test]
async fn a_folder_without_its_project_row_on_the_same_side_grants_nothing() {
    let w = world().await.unwrap();
    // The person's own folder rows have no project row of theirs: the role's
    // grant on the project must not bring them to life.
    w.own_folder(w.a).await.unwrap();
    let id = roles::create(&w.pool, &role("Sales", vec![on(w.sales)], vec![]))
        .await
        .unwrap()
        .id;
    w.assign(Some(id)).await.unwrap();
    let perms = w.effective().await.unwrap();
    assert_eq!(perms.projects, vec![w.grant(w.sales, false, false)]);
    assert!(perms.folders.is_empty(), "{perms:?}");

    // And a role's folder row without the role's project row, which the
    // repository refuses to write, gets nothing from the person's grant.
    w.own_project(w.hr, false, false).await.unwrap();
    sqlx::query("INSERT INTO role_folders (role_id, folder_id, can_build) VALUES (?, ?, 1)")
        .bind(id)
        .bind(w.h)
        .execute(&w.pool)
        .await
        .unwrap();
    let perms = w.effective().await.unwrap();
    assert!(perms.folders.is_empty(), "{perms:?}");
    assert!(perms.build_folders.is_empty(), "{perms:?}");
}

#[tokio::test]
async fn a_change_of_role_shows_in_the_next_read() {
    let w = world().await.unwrap();
    let viewing = role("Sales", vec![on(w.sales)], vec![see(w.a)]);
    let sales = roles::create(&w.pool, &viewing).await.unwrap().id;
    w.assign(Some(sales)).await.unwrap();
    assert!(w.effective().await.unwrap().build_folders.is_empty());

    let building = role("Sales", vec![on(w.sales)], vec![build(w.b)]);
    roles::update(&w.pool, sales, &building).await.unwrap();
    let perms = w.effective().await.unwrap();
    assert_eq!(perms.folders, vec![w.folder(w.b, w.sales)]);
    assert_eq!(perms.build_folders, vec![w.b]);

    let other = role("HR", vec![on(w.hr)], vec![see(w.h)]);
    let hr = roles::create(&w.pool, &other).await.unwrap().id;
    w.assign(Some(hr)).await.unwrap();
    let perms = w.effective().await.unwrap();
    assert_eq!(perms.folders, vec![w.folder(w.h, w.hr)]);
    assert!(perms.build_folders.is_empty());

    w.assign(None).await.unwrap();
    assert_eq!(w.effective().await.unwrap(), nothing());
}

#[tokio::test]
async fn a_role_reaches_its_holders_only() {
    let w = world().await.unwrap();
    let input = role("Sales", vec![on(w.sales)], vec![build(w.a)]);
    let id = roles::create(&w.pool, &input).await.unwrap().id;
    let other = common::viewer(&w.pool, "other@x.com").await.unwrap().id;
    users::update(&w.pool, other, Role::Viewer, true, Some(id))
        .await
        .unwrap();
    assert_eq!(w.effective().await.unwrap(), nothing());
}
