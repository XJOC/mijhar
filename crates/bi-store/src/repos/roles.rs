//! Written roles: a name, the folders and databases it grants, and the users
//! who hold it (`users::update` assigns it). `permissions::for_user` adds what
//! a role grants to what its holder was granted alone.

use std::collections::{HashMap, HashSet};
use std::ops::RangeInclusive;

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, Sqlite, SqlitePool, Transaction};

use crate::error::{StoreError, invalid_reference, restricted};
use crate::json_fields;

const MAX_ROLES: i64 = 100;
const MAX_FOLDERS: usize = 2000;
const MAX_DATABASES: usize = 200;
const NAME_CHARS: RangeInclusive<usize> = 1..=60;
/// What the built-in roles are called on screen, in both languages: a written
/// role with one of these names could not be told apart from them.
const BUILT_IN_NAMES: [&str; 4] = ["مدير", "مشاهد", "admin", "viewer"];

/// One folder a role grants, with everything under it.
#[derive(Debug, Clone, PartialEq, Eq, FromRow, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RoleFolder {
    pub folder_id: i64,
    pub can_build: bool,
}

/// One database whose tables a role may browse.
#[derive(Debug, Clone, PartialEq, Eq, FromRow, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RoleDatabase {
    pub project_id: i64,
}

/// Everything one role grants. A folder and a database stand apart: neither
/// needs the other.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct RoleGrants {
    pub folders: Vec<RoleFolder>,
    pub databases: Vec<RoleDatabase>,
}

/// What an admin writes. The name is stored trimmed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RoleInput {
    pub name: String,
    pub grants: RoleGrants,
}

/// A written role as stored, with how many users hold it. `models::Role` is
/// the built-in one, admin or viewer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WrittenRole {
    pub id: i64,
    pub name: String,
    pub users: i64,
    pub grants: RoleGrants,
}

#[derive(FromRow)]
struct FolderRow {
    role_id: i64,
    #[sqlx(flatten)]
    grant: RoleFolder,
}

#[derive(FromRow)]
struct DatabaseRow {
    role_id: i64,
    #[sqlx(flatten)]
    grant: RoleDatabase,
}

/// Every role by name.
pub async fn list(pool: &SqlitePool) -> Result<Vec<WrittenRole>, StoreError> {
    load(pool, i64::MIN..=i64::MAX).await
}

pub async fn get(pool: &SqlitePool, id: i64) -> Result<WrittenRole, StoreError> {
    let mut found = load(pool, id..=id).await?;
    found.pop().ok_or(StoreError::NotFound)
}

/// The name of a role, without its grants, for the signed-in user's own
/// answer.
pub async fn name_of(pool: &SqlitePool, id: i64) -> Result<Option<String>, StoreError> {
    let name = sqlx::query_scalar("SELECT name FROM roles WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?;
    Ok(name)
}

/// What one role grants, to show a holder apart from their own grants. A role
/// that does not exist grants nothing.
pub async fn grants(pool: &SqlitePool, role_id: i64) -> Result<RoleGrants, StoreError> {
    let mut tx = pool.begin().await?;
    let mut found = grants_of(&mut tx, role_id..=role_id).await?;
    Ok(found.remove(&role_id).unwrap_or_default())
}

/// The roles whose id is in `ids`. Three queries however many there are.
async fn load(pool: &SqlitePool, ids: RangeInclusive<i64>) -> Result<Vec<WrittenRole>, StoreError> {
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
    let mut grants = grants_of(&mut tx, ids).await?;
    Ok(roles
        .into_iter()
        .map(|(id, name, users)| WrittenRole {
            id,
            name,
            users,
            grants: grants.remove(&id).unwrap_or_default(),
        })
        .collect())
}

/// The grants of the roles whose id is in `ids`, by role: two queries, and the
/// rows are grouped here.
async fn grants_of(
    tx: &mut Transaction<'_, Sqlite>,
    ids: RangeInclusive<i64>,
) -> Result<HashMap<i64, RoleGrants>, StoreError> {
    let folders: Vec<FolderRow> = sqlx::query_as(
        "SELECT * FROM role_folders WHERE role_id BETWEEN ? AND ? ORDER BY role_id, folder_id",
    )
    .bind(ids.start())
    .bind(ids.end())
    .fetch_all(&mut **tx)
    .await?;
    let databases: Vec<DatabaseRow> = sqlx::query_as(
        "SELECT * FROM role_projects WHERE role_id BETWEEN ? AND ? ORDER BY role_id, project_id",
    )
    .bind(ids.start())
    .bind(ids.end())
    .fetch_all(&mut **tx)
    .await?;

    let mut grants: HashMap<i64, RoleGrants> = HashMap::new();
    for row in folders {
        let role = grants.entry(row.role_id).or_default();
        role.folders.push(row.grant);
    }
    for row in databases {
        let role = grants.entry(row.role_id).or_default();
        role.databases.push(row.grant);
    }
    Ok(grants)
}

/// A repeated name, in any case, and the name of a built-in role are
/// `Conflict`. The 101st role, and values that break a rule of `RoleInput`,
/// are `InvalidInput`.
pub async fn create(pool: &SqlitePool, input: &RoleInput) -> Result<WrittenRole, StoreError> {
    let name = check(input)?;
    let mut tx = pool.begin().await?;
    // The insert comes first: it takes the write lock, so the count it makes
    // still holds at the commit.
    let id: Option<i64> = sqlx::query_scalar(
        "INSERT INTO roles (name) SELECT ?1 WHERE (SELECT COUNT(*) FROM roles) < ?2 RETURNING id",
    )
    .bind(name)
    .bind(MAX_ROLES)
    .fetch_optional(&mut *tx)
    .await?;
    let id = id.ok_or(StoreError::InvalidInput)?;
    write_grants(&mut tx, id, &input.grants).await?;
    tx.commit().await?;
    get(pool, id).await
}

/// Renames the role and replaces all of its grants, in one transaction.
/// Refuses what `create` refuses.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    input: &RoleInput,
) -> Result<WrittenRole, StoreError> {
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
    sqlx::query("DELETE FROM role_folders WHERE role_id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM role_projects WHERE role_id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    write_grants(&mut tx, id, &input.grants).await?;
    tx.commit().await?;
    get(pool, id).await
}

/// Its grants go with it. A role that any user holds, active or not, is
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
    if BUILT_IN_NAMES.contains(&name.to_lowercase().as_str()) {
        return Err(StoreError::Conflict);
    }
    let RoleGrants { folders, databases } = &input.grants;
    let (mut folder_ids, mut database_ids) = (HashSet::new(), HashSet::new());
    let valid = NAME_CHARS.contains(&name.chars().count())
        && folders.len() <= MAX_FOLDERS
        && databases.len() <= MAX_DATABASES
        && folders.iter().all(|f| folder_ids.insert(f.folder_id))
        && databases.iter().all(|d| database_ids.insert(d.project_id));
    if valid {
        Ok(name)
    } else {
        Err(StoreError::InvalidInput)
    }
}

/// Stores the grants of a role that has none, one statement for each table
/// whatever the number of rows. A folder or database that does not exist is
/// `InvalidInput`.
async fn write_grants(
    tx: &mut Transaction<'_, Sqlite>,
    role_id: i64,
    grants: &RoleGrants,
) -> Result<(), StoreError> {
    sqlx::query(
        "INSERT INTO role_folders (role_id, folder_id, can_build) \
         SELECT ?1, value ->> 'folder_id', value ->> 'can_build' FROM json_each(?2)",
    )
    .bind(role_id)
    .bind(json_fields::encode(&grants.folders)?)
    .execute(&mut **tx)
    .await
    .map_err(invalid_reference)?;
    sqlx::query(
        "INSERT INTO role_projects (role_id, project_id) \
         SELECT ?1, value ->> 'project_id' FROM json_each(?2)",
    )
    .bind(role_id)
    .bind(json_fields::encode(&grants.databases)?)
    .execute(&mut **tx)
    .await
    .map_err(invalid_reference)?;
    Ok(())
}
