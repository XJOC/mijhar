//! Written roles: a name, what it grants on each project and folder, and the
//! users who hold it (`users::update` assigns it). `permissions::for_user`
//! adds what a role grants to what its holder was granted alone.

use std::collections::{HashMap, HashSet};
use std::ops::RangeInclusive;

use serde::Serialize;
use sqlx::{FromRow, Sqlite, SqlitePool, Transaction};

use crate::error::{StoreError, restricted};
use crate::json_fields;

/// Written roles the instance may have.
pub const MAX_ROLES: i64 = 100;
/// Projects one role may grant.
pub const MAX_PROJECTS: usize = 200;
/// Folders one role may grant.
pub const MAX_FOLDERS: usize = 2000;
const NAME_CHARS: RangeInclusive<usize> = 1..=60;

/// What a role grants on one project. `can_build` is building in every folder
/// of it, so it needs `all_folders`.
#[derive(Debug, Clone, PartialEq, Eq, FromRow, Serialize)]
pub struct RoleProject {
    pub project_id: i64,
    pub all_folders: bool,
    pub can_browse_tables: bool,
    pub can_build: bool,
}

/// One folder a role grants. Its project is among the role's projects.
#[derive(Debug, Clone, PartialEq, Eq, FromRow, Serialize)]
pub struct RoleFolder {
    pub folder_id: i64,
    pub can_build: bool,
}

/// What an admin writes. The name is stored trimmed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RoleInput {
    pub name: String,
    pub projects: Vec<RoleProject>,
    pub folders: Vec<RoleFolder>,
}

/// A written role as stored, with how many users hold it. `models::Role` is
/// the built-in one, admin or viewer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CustomRole {
    pub id: i64,
    pub name: String,
    pub users: i64,
    pub projects: Vec<RoleProject>,
    pub folders: Vec<RoleFolder>,
}

#[derive(FromRow)]
struct ProjectRow {
    role_id: i64,
    #[sqlx(flatten)]
    grant: RoleProject,
}

#[derive(FromRow)]
struct FolderRow {
    role_id: i64,
    #[sqlx(flatten)]
    grant: RoleFolder,
}

/// Every role by name, at most `MAX_ROLES`.
pub async fn list(pool: &SqlitePool) -> Result<Vec<CustomRole>, StoreError> {
    load(pool, i64::MIN..=i64::MAX).await
}

pub async fn get(pool: &SqlitePool, id: i64) -> Result<CustomRole, StoreError> {
    let mut found = load(pool, id..=id).await?;
    found.pop().ok_or(StoreError::NotFound)
}

/// The roles whose id is in `ids`. Three queries however many there are, and
/// the rows are grouped here.
async fn load(pool: &SqlitePool, ids: RangeInclusive<i64>) -> Result<Vec<CustomRole>, StoreError> {
    // One read transaction, so the three queries see the same roles.
    let mut tx = pool.begin().await?;
    let roles: Vec<(i64, String, i64)> = sqlx::query_as(
        "SELECT r.id, r.name, COUNT(u.id) FROM roles r LEFT JOIN users u ON u.role_id = r.id \
         WHERE r.id BETWEEN ? AND ? GROUP BY r.id ORDER BY r.name, r.id",
    )
    .bind(ids.start())
    .bind(ids.end())
    .fetch_all(&mut *tx)
    .await?;
    let projects: Vec<ProjectRow> = sqlx::query_as(
        "SELECT * FROM role_projects WHERE role_id BETWEEN ? AND ? ORDER BY role_id, project_id",
    )
    .bind(ids.start())
    .bind(ids.end())
    .fetch_all(&mut *tx)
    .await?;
    let folders: Vec<FolderRow> = sqlx::query_as(
        "SELECT * FROM role_folders WHERE role_id BETWEEN ? AND ? ORDER BY role_id, folder_id",
    )
    .bind(ids.start())
    .bind(ids.end())
    .fetch_all(&mut *tx)
    .await?;

    let mut projects_of: HashMap<i64, Vec<RoleProject>> = HashMap::new();
    for row in projects {
        projects_of.entry(row.role_id).or_default().push(row.grant);
    }
    let mut folders_of: HashMap<i64, Vec<RoleFolder>> = HashMap::new();
    for row in folders {
        folders_of.entry(row.role_id).or_default().push(row.grant);
    }
    Ok(roles
        .into_iter()
        .map(|(id, name, users)| CustomRole {
            id,
            name,
            users,
            projects: projects_of.remove(&id).unwrap_or_default(),
            folders: folders_of.remove(&id).unwrap_or_default(),
        })
        .collect())
}

/// A repeated name, in any case, is `Conflict`. The 101st role, and rows that
/// break the rules of `RoleInput`, are `InvalidInput`.
pub async fn create(pool: &SqlitePool, input: &RoleInput) -> Result<CustomRole, StoreError> {
    let name = check(input)?;
    let mut tx = pool.begin().await?;
    // The insert comes first: it takes the write lock the checks need.
    let id: Option<i64> = sqlx::query_scalar(
        "INSERT INTO roles (name) SELECT ?1 WHERE (SELECT COUNT(*) FROM roles) < ?2 RETURNING id",
    )
    .bind(name)
    .bind(MAX_ROLES)
    .fetch_optional(&mut *tx)
    .await?;
    let id = id.ok_or(StoreError::InvalidInput)?;
    write_rows(&mut tx, id, input).await?;
    tx.commit().await?;
    get(pool, id).await
}

/// Renames the role and replaces all of its rows, in one transaction.
/// Refuses what `create` refuses.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    input: &RoleInput,
) -> Result<CustomRole, StoreError> {
    let name = check(input)?;
    let mut tx = pool.begin().await?;
    let done = sqlx::query("UPDATE roles SET name = ? WHERE id = ?")
        .bind(name)
        .bind(id)
        .execute(&mut *tx)
        .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    sqlx::query("DELETE FROM role_projects WHERE role_id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM role_folders WHERE role_id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    write_rows(&mut tx, id, input).await?;
    tx.commit().await?;
    get(pool, id).await
}

/// Its rows go with it. A role that any user holds, active or not, is
/// `RoleInUse`.
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM roles WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await
        .map_err(|err| match restricted(err) {
            StoreError::NotEmpty => StoreError::RoleInUse,
            other => other,
        })?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

/// The rules that need no database. Returns the name as it is stored.
fn check(input: &RoleInput) -> Result<&str, StoreError> {
    let name = input.name.trim();
    let mut projects = HashSet::new();
    let mut folders = HashSet::new();
    let valid = NAME_CHARS.contains(&name.chars().count())
        && input.projects.len() <= MAX_PROJECTS
        && input.folders.len() <= MAX_FOLDERS
        && input
            .projects
            .iter()
            .all(|p| projects.insert(p.project_id) && (!p.can_build || p.all_folders))
        && input.folders.iter().all(|f| folders.insert(f.folder_id));
    if valid {
        Ok(name)
    } else {
        Err(StoreError::InvalidInput)
    }
}

/// Stores the rows of a role that has none, after checking that every project
/// exists and every folder is in one of them.
async fn write_rows(
    tx: &mut Transaction<'_, Sqlite>,
    role_id: i64,
    input: &RoleInput,
) -> Result<(), StoreError> {
    let project_ids: Vec<i64> = input.projects.iter().map(|p| p.project_id).collect();
    let folder_ids: Vec<i64> = input.folders.iter().map(|f| f.folder_id).collect();
    let project_ids = json_fields::encode(&project_ids)?;
    let (projects, folders): (i64, i64) = sqlx::query_as(
        "SELECT (SELECT COUNT(*) FROM projects WHERE id IN (SELECT value FROM json_each(?1))), \
                (SELECT COUNT(*) FROM folders WHERE id IN (SELECT value FROM json_each(?2)) \
                    AND project_id IN (SELECT value FROM json_each(?1)))",
    )
    .bind(&project_ids)
    .bind(json_fields::encode(&folder_ids)?)
    .fetch_one(&mut **tx)
    .await?;
    let all_found = usize::try_from(projects) == Ok(input.projects.len())
        && usize::try_from(folders) == Ok(input.folders.len());
    if !all_found {
        return Err(StoreError::InvalidInput);
    }
    // One statement for each table, whatever the number of rows.
    sqlx::query(
        "INSERT INTO role_projects \
             (role_id, project_id, all_folders, can_browse_tables, can_build) \
         SELECT ?1, value ->> 'project_id', value ->> 'all_folders', \
                value ->> 'can_browse_tables', value ->> 'can_build' FROM json_each(?2)",
    )
    .bind(role_id)
    .bind(json_fields::encode(&input.projects)?)
    .execute(&mut **tx)
    .await?;
    sqlx::query(
        "INSERT INTO role_folders (role_id, folder_id, can_build) \
         SELECT ?1, value ->> 'folder_id', value ->> 'can_build' FROM json_each(?2)",
    )
    .bind(role_id)
    .bind(json_fields::encode(&input.folders)?)
    .execute(&mut **tx)
    .await?;
    Ok(())
}
