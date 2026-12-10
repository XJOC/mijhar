//! What the signed-in user sees and browses, for the routes that name a
//! dashboard, a card or a database by id.

use bi_store::StoreError;
use bi_store::models::{Dashboard, Project, Role, UserPermissions};
use bi_store::repos::{dashboards, folders, permissions, projects};
use sqlx::SqlitePool;

use crate::error::AppError;
use crate::rbac::{self, FolderAccess};

/// The one read of grants and of the tree a request needs, however many
/// dashboards or cards it asks about.
pub async fn folder_access(
    pool: &SqlitePool,
    role: Role,
    user_id: i64,
) -> Result<FolderAccess, AppError> {
    let perms = permissions::for_user(pool, user_id).await?;
    let tree = folders::tree(pool).await?;
    Ok(FolderAccess::new(role, &perms, &tree))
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

/// The database the user may browse. One they may not browse is `403` whether
/// or not it exists, so a viewer cannot tell which ids are taken; only an
/// admin sees `404`.
pub async fn browsable_project(
    pool: &SqlitePool,
    role: Role,
    perms: &UserPermissions,
    project_id: i64,
) -> Result<Project, AppError> {
    let project = match projects::get(pool, project_id).await {
        Err(StoreError::NotFound) if !rbac::is_admin(role) => return Err(AppError::Forbidden),
        found => found?,
    };
    if !rbac::can_browse(role, perms, &project) {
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
