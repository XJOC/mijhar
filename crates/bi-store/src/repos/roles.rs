//! Roles: a name, the folders and databases it grants, and the users who hold
//! it. Every user holds one (`users::update` assigns it), and what they may do
//! is what it grants. The admin role is the one marked `is_admin`: it may do
//! everything, and is neither changed nor deleted.

use std::collections::{HashMap, HashSet};
use std::ops::RangeInclusive;

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, Sqlite, SqliteExecutor, SqlitePool, Transaction};

use crate::error::{StoreError, invalid_reference, restricted};
use crate::json_fields;

const MAX_ROLES: i64 = 500;
const MAX_FOLDERS: usize = 2000;
const MAX_DATABASES: usize = 200;
const NAME_CHARS: RangeInclusive<usize> = 1..=60;
/// What the admin role is called in English. Its stored name, "مدير", is
/// already taken by the unique index; the screen translates it.
const ADMIN_NAME: &str = "admin";
/// The role a person who signs themself in holds. `015_roles_only.sql` makes
/// it empty, but it is a role like the others and an admin may change it.
const VIEWER_NAME: &str = "مشاهد";

/// One folder a role grants, with everything under it.
#[derive(Debug, Clone, PartialEq, Eq, FromRow, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RoleFolder {
    pub folder_id: i64,
    pub can_build: bool,
}

/// One database a role may use.
#[derive(Debug, Clone, PartialEq, Eq, FromRow, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RoleDatabase {
    /// Absent on the original wire format, which includes SQL access.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub builder_only: bool,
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

/// A role as stored, with how many users hold it. `models::Role` is what a
/// user is: admin or viewer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WrittenRole {
    pub id: i64,
    pub name: String,
    pub is_admin: bool,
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

/// The admin role, then every other by name.
pub async fn list(pool: &SqlitePool) -> Result<Vec<WrittenRole>, StoreError> {
    load(pool, i64::MIN..=i64::MAX).await
}

pub async fn get(pool: &SqlitePool, id: i64) -> Result<WrittenRole, StoreError> {
    let mut found = load(pool, id..=id).await?;
    found.pop().ok_or(StoreError::NotFound)
}

/// The roles whose id is in `ids`. Three queries however many there are.
async fn load(pool: &SqlitePool, ids: RangeInclusive<i64>) -> Result<Vec<WrittenRole>, StoreError> {
    // One read transaction, so the three queries see the same roles.
    let mut tx = pool.begin().await?;
    let roles: Vec<(i64, String, bool, i64)> = sqlx::query_as(
        "SELECT r.id, r.name, r.is_admin, COUNT(ur.user_id) FROM roles r \
         LEFT JOIN user_roles ur ON ur.role_id = r.id \
         WHERE r.id BETWEEN ? AND ? GROUP BY r.id ORDER BY r.is_admin DESC, r.name, r.id",
    )
    .bind(ids.start())
    .bind(ids.end())
    .fetch_all(&mut *tx)
    .await?;
    let mut grants = grants_of(&mut tx, ids).await?;
    Ok(roles
        .into_iter()
        .map(|(id, name, is_admin, users)| WrittenRole {
            id,
            name,
            is_admin,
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

/// A repeated name, in any case, and the admin's English name are `Conflict`.
/// The 501st role, and values that break a rule of `RoleInput`, are
/// `InvalidInput`.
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
/// Refuses what `create` refuses; the admin role is a `Conflict`.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    input: &RoleInput,
) -> Result<WrittenRole, StoreError> {
    let name = check(input)?;
    let mut tx = pool.begin().await?;
    let done = sqlx::query("UPDATE roles SET name = ? WHERE id = ? AND is_admin = 0")
        .bind(name)
        .bind(id)
        .execute(&mut *tx)
        .await?;
    if done.rows_affected() == 0 {
        return Err(unchanged(&mut *tx, id).await?);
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

/// Its grants go with it. The admin role is a `Conflict`, and a role that any
/// user holds, active or not, is `RoleInUse`.
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM roles WHERE id = ? AND is_admin = 0")
        .bind(id)
        .execute(pool)
        .await
        .map_err(|err| match restricted(err) {
            StoreError::NotEmpty => StoreError::RoleInUse,
            other => other,
        })?;
    if done.rows_affected() == 0 {
        return Err(unchanged(pool, id).await?);
    }
    Ok(())
}

/// The id of the role a person who signs themself in takes: the one named
/// "مشاهد", made here when it was deleted. `None` when it grants a folder or a
/// database, so that turning sign-in accounts on never hands every person who
/// may sign in what the admin gave to a role for someone else. It is never the
/// admin's role.
pub(crate) async fn sign_in_role(
    tx: &mut Transaction<'_, Sqlite>,
) -> Result<Option<i64>, StoreError> {
    let found: Option<i64> =
        sqlx::query_scalar("SELECT id FROM roles WHERE name = ? AND is_admin = 0")
            .bind(VIEWER_NAME)
            .fetch_optional(&mut **tx)
            .await?;
    let Some(id) = found else {
        let made = sqlx::query_scalar("INSERT INTO roles (name) VALUES (?) RETURNING id")
            .bind(VIEWER_NAME)
            .fetch_one(&mut **tx)
            .await?;
        return Ok(Some(made));
    };
    let grants: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM role_folders WHERE role_id = ?1) \
             OR EXISTS (SELECT 1 FROM role_projects WHERE role_id = ?1)",
    )
    .bind(id)
    .fetch_one(&mut **tx)
    .await?;
    Ok((!grants).then_some(id))
}

/// Why a write to the role `id` touched nothing: it is the admin's, or there
/// is no such role.
async fn unchanged<'e>(
    executor: impl SqliteExecutor<'e>,
    id: i64,
) -> Result<StoreError, StoreError> {
    let exists: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM roles WHERE id = ?)")
        .bind(id)
        .fetch_one(executor)
        .await?;
    Ok(if exists {
        StoreError::Conflict
    } else {
        StoreError::NotFound
    })
}

/// The rules that need no database. Returns the name as it is stored.
fn check(input: &RoleInput) -> Result<&str, StoreError> {
    let name = input.name.trim();
    if name.eq_ignore_ascii_case(ADMIN_NAME) {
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
        "INSERT INTO role_projects (role_id, project_id, builder_only) \
         SELECT ?1, value ->> 'project_id', coalesce(value ->> 'builder_only', 0) FROM json_each(?2)",
    )
    .bind(role_id)
    .bind(json_fields::encode(&grants.databases)?)
    .execute(&mut **tx)
    .await
    .map_err(invalid_reference)?;
    Ok(())
}
