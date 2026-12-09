use sqlx::{FromRow, SqlitePool};

use crate::error::StoreError;
use crate::models::{FolderPermission, ProjectPermission, UserPermissions};

/// A project grant with whether its holder builds there.
#[derive(FromRow)]
struct ProjectAccess {
    #[sqlx(flatten)]
    grant: ProjectPermission,
    can_build: bool,
}

/// A folder grant with whether its holder builds in it.
#[derive(FromRow)]
struct FolderAccess {
    #[sqlx(flatten)]
    grant: FolderPermission,
    can_build: bool,
}

/// A second grant for the same user and project is a `Conflict`; a missing
/// user or project is `NotFound`.
pub async fn grant_project(pool: &SqlitePool, perm: &ProjectPermission) -> Result<(), StoreError> {
    sqlx::query(
        "INSERT INTO project_permissions (user_id, project_id, all_folders, can_browse_tables) \
         VALUES (?, ?, ?, ?)",
    )
    .bind(perm.user_id)
    .bind(perm.project_id)
    .bind(perm.all_folders)
    .bind(perm.can_browse_tables)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn update_project(pool: &SqlitePool, perm: &ProjectPermission) -> Result<(), StoreError> {
    let done = sqlx::query(
        "UPDATE project_permissions SET all_folders = ?, can_browse_tables = ? \
         WHERE user_id = ? AND project_id = ?",
    )
    .bind(perm.all_folders)
    .bind(perm.can_browse_tables)
    .bind(perm.user_id)
    .bind(perm.project_id)
    .execute(pool)
    .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

/// Removes the project grant and, in the same transaction, the user's grants
/// on that project's folders, so a later re-grant starts clean.
pub async fn revoke_project(
    pool: &SqlitePool,
    user_id: i64,
    project_id: i64,
) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    sqlx::query(
        "DELETE FROM folder_permissions WHERE user_id = ? \
         AND folder_id IN (SELECT id FROM folders WHERE project_id = ?)",
    )
    .bind(user_id)
    .bind(project_id)
    .execute(&mut *tx)
    .await?;
    let done = sqlx::query("DELETE FROM project_permissions WHERE user_id = ? AND project_id = ?")
        .bind(user_id)
        .bind(project_id)
        .execute(&mut *tx)
        .await?;
    if done.rows_affected() == 0 {
        // Dropping `tx` rolls back the folder deletes.
        return Err(StoreError::NotFound);
    }
    tx.commit().await?;
    Ok(())
}

pub async fn grant_folder(
    pool: &SqlitePool,
    user_id: i64,
    folder_id: i64,
) -> Result<(), StoreError> {
    sqlx::query("INSERT INTO folder_permissions (user_id, folder_id) VALUES (?, ?)")
        .bind(user_id)
        .bind(folder_id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn revoke_folder(
    pool: &SqlitePool,
    user_id: i64,
    folder_id: i64,
) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM folder_permissions WHERE user_id = ? AND folder_id = ?")
        .bind(user_id)
        .bind(folder_id)
        .execute(pool)
        .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

/// What the user may do: their own grants together with their written role's,
/// OR for every project and folder. Every permission check reads this, so it
/// stays two queries.
///
/// A folder counts only beside its project on the same side: a role's folder
/// needs the role's project row, and the person's folder needs the person's.
pub async fn for_user(pool: &SqlitePool, user_id: i64) -> Result<UserPermissions, StoreError> {
    let projects: Vec<ProjectAccess> = sqlx::query_as(
        "SELECT ?1 AS user_id, project_id, MAX(all_folders) AS all_folders, \
                MAX(can_browse_tables) AS can_browse_tables, MAX(can_build) AS can_build \
         FROM (SELECT project_id, all_folders, can_browse_tables, 0 AS can_build \
               FROM project_permissions WHERE user_id = ?1 \
               UNION ALL \
               SELECT rp.project_id, rp.all_folders, rp.can_browse_tables, rp.can_build \
               FROM users u JOIN role_projects rp ON rp.role_id = u.role_id WHERE u.id = ?1) \
         GROUP BY project_id ORDER BY project_id",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;
    let folders: Vec<FolderAccess> = sqlx::query_as(
        "SELECT ?1 AS user_id, folder_id, project_id, MAX(can_build) AS can_build \
         FROM (SELECT fp.folder_id, f.project_id, 0 AS can_build FROM folder_permissions fp \
               JOIN folders f ON f.id = fp.folder_id \
               JOIN project_permissions pp \
                 ON pp.user_id = fp.user_id AND pp.project_id = f.project_id \
               WHERE fp.user_id = ?1 \
               UNION ALL \
               SELECT rf.folder_id, f.project_id, rf.can_build FROM users u \
               JOIN role_folders rf ON rf.role_id = u.role_id \
               JOIN folders f ON f.id = rf.folder_id \
               JOIN role_projects rp \
                 ON rp.role_id = rf.role_id AND rp.project_id = f.project_id \
               WHERE u.id = ?1) \
         GROUP BY folder_id, project_id ORDER BY folder_id",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;
    let build_projects = projects.iter().filter(|p| p.can_build);
    let build_folders = folders.iter().filter(|f| f.can_build);
    Ok(UserPermissions {
        build_projects: build_projects.map(|p| p.grant.project_id).collect(),
        build_folders: build_folders.map(|f| f.grant.folder_id).collect(),
        projects: projects.into_iter().map(|p| p.grant).collect(),
        folders: folders.into_iter().map(|f| f.grant).collect(),
    })
}

/// The grants made to the person themself, as stored: what the permissions
/// screen shows and edits. Nothing of their written role is in it.
pub async fn own(pool: &SqlitePool, user_id: i64) -> Result<UserPermissions, StoreError> {
    let projects: Vec<ProjectPermission> =
        sqlx::query_as("SELECT * FROM project_permissions WHERE user_id = ? ORDER BY project_id")
            .bind(user_id)
            .fetch_all(pool)
            .await?;
    let folders: Vec<FolderPermission> = sqlx::query_as(
        "SELECT fp.user_id, fp.folder_id, f.project_id FROM folder_permissions fp \
         JOIN folders f ON f.id = fp.folder_id WHERE fp.user_id = ? ORDER BY fp.folder_id",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;
    Ok(UserPermissions {
        projects,
        folders,
        build_projects: Vec::new(),
        build_folders: Vec::new(),
    })
}
