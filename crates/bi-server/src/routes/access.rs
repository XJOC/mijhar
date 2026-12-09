//! What of the folder tree the signed-in user sees, for the routes that name a
//! dashboard or a card by id.

use bi_store::models::{Dashboard, Role};
use bi_store::repos::{dashboards, folders, permissions};
use sqlx::SqlitePool;

use crate::error::AppError;
use crate::rbac::FolderAccess;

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

/// The name of the project a folder is in, for a message that says where it
/// came from.
pub async fn project_name(pool: &SqlitePool, folder_id: i64) -> Result<String, AppError> {
    let tree = folders::tree(pool).await?;
    let project = tree.project_of(folder_id);
    Ok(project
        .map(|folder| folder.name.clone())
        .unwrap_or_default())
}
