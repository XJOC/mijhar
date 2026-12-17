//! What the signed-in user sees and browses, for the routes that list it and
//! the routes that name a dashboard, a card or a database by id.

use bi_store::StoreError;
use bi_store::folder_tree::FolderTree;
use bi_store::models::{Dashboard, FieldSourceState, Folder, Project, Role, User, UserPermissions};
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

/// Discovery only. Keep the project list's display order and never promote a
/// selected grant to a general database permission.
pub(crate) async fn discovery_databases(
    pool: &SqlitePool,
    user: &User,
    perms: &UserPermissions,
) -> Result<Vec<(Project, bool)>, AppError> {
    let selected = if perms.field_sources.is_empty() || rbac::is_admin(user.role) {
        Vec::new()
    } else {
        rbac::browse::selected_projects(pool, user).await?
    };
    Ok(projects::list(pool)
        .await?
        .into_iter()
        .filter_map(|project| {
            let limited = selected.binary_search(&project.id).is_ok();
            let visible = if limited {
                project.is_active
                    && project.kind == "mysql"
                    && perms.field_sources.get(&project.id) == Some(&FieldSourceState::Ready)
            } else {
                rbac::uses_database(user.role, perms, project.id)
            };
            visible.then_some((project, limited))
        })
        .collect())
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
