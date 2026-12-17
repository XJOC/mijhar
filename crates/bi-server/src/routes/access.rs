//! What the signed-in user sees and browses, for the routes that list it and
//! the routes that name a dashboard, a card or a database by id.

use bi_store::StoreError;
use bi_store::folder_tree::FolderTree;
use bi_store::models::{Dashboard, Folder, Project, Role, UserPermissions};
use bi_store::repos::{dashboards, folders, permissions, projects};
use sqlx::SqlitePool;

use crate::error::AppError;
use crate::rbac::{self, FolderAccess};

/// Resolve inherited access from grants and folder ancestry in the same snapshot.
pub async fn grants_and_folders(
    pool: &SqlitePool,
    role: Role,
    user_id: i64,
) -> Result<(UserPermissions, FolderAccess), AppError> {
    let mut tx = pool.begin().await.map_err(StoreError::from)?;
    let perms = permissions::for_user_in(&mut tx, user_id).await?;
    let tree = folders::tree(&mut *tx).await?;
    tx.commit().await.map_err(StoreError::from)?;
    let access = FolderAccess::new(role, &perms, &tree);
    Ok((perms, access))
}

/// The folders with a place in the user's tree, as the tree and the search
/// list them: each project in display order, followed by what is in it. Of
/// these, only those `sees` says show their dashboards.
pub fn listed_folders<'a>(tree: &'a FolderTree, access: &FolderAccess) -> Vec<&'a Folder> {
    let mut listed = Vec::new();
    let mut next: Vec<&Folder> = tree.roots().filter(|f| access.lists(f.id)).collect();
    next.reverse();
    while let Some(folder) = next.pop() {
        listed.push(folder);
        let at = next.len();
        next.extend(tree.children(folder.id).filter(|f| access.lists(f.id)));
        next[at..].reverse();
    }
    listed
}

/// The databases the user uses, by name. An admin's include those that are
/// off.
pub async fn used_databases(
    pool: &SqlitePool,
    role: Role,
    perms: &UserPermissions,
) -> Result<Vec<Project>, AppError> {
    let mut databases = projects::list(pool).await?;
    databases.retain(|database| rbac::uses_database(role, perms, database.id));
    Ok(databases)
}

/// A dashboard that does not exist is `404`; one in a folder the user does
/// not see is `403`.
pub async fn open_dashboard(
    pool: &SqlitePool,
    access: &FolderAccess,
    id: i64,
) -> Result<Dashboard, AppError> {
    let dashboard = dashboards::get(pool, id).await?;
    if !access.sees(dashboard.folder_id) {
        return Err(AppError::Forbidden);
    }
    Ok(dashboard)
}

/// A database the user uses. One they do not is `403` whether or not it
/// exists, so a viewer cannot tell which ids are taken; only an admin sees
/// `404`.
pub async fn used_project(
    pool: &SqlitePool,
    role: Role,
    perms: &UserPermissions,
    project_id: i64,
) -> Result<Project, AppError> {
    permitted_project(pool, role, project_id, |id| {
        rbac::uses_database(role, perms, id)
    })
    .await
}

pub(super) async fn permitted_project(
    pool: &SqlitePool,
    role: Role,
    project_id: i64,
    allowed: impl FnOnce(i64) -> bool,
) -> Result<Project, AppError> {
    let project = match projects::get(pool, project_id).await {
        Err(StoreError::NotFound) if !rbac::is_admin(role) => return Err(AppError::Forbidden),
        found => found?,
    };
    if !allowed(project.id) {
        return Err(AppError::Forbidden);
    }
    Ok(project)
}

/// The name of the project a folder is in, for a message that says where it
/// came from.
pub async fn project_name(pool: &SqlitePool, folder_id: i64) -> Result<String, AppError> {
    let tree = folders::tree(pool).await?;
    let project = tree.project_of(folder_id);
    Ok(project
        .map(|folder| folder.name.clone())
        .unwrap_or_default())
}
