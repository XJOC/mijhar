pub mod origin;

use sqlx::SqlitePool;

use super::permissions;
use crate::error::{StoreError, restricted};
use crate::models::{Project, SealedPassword};

/// How the project database is reached. One variant, so a project cannot
/// have both or neither.
#[derive(Debug, Clone)]
pub enum ConnectionInput {
    /// The name of the environment variable that holds the URL.
    EnvUrl(String),
    /// Fields entered on the admin screen. `password: None` keeps the stored
    /// one, if any.
    Fields {
        host: String,
        port: i64,
        user: String,
        password: Option<SealedPassword>,
    },
}

/// The editable fields of a project, for both create and update.
#[derive(Debug, Clone)]
pub struct ProjectInput {
    pub name: String,
    pub slug: String,
    pub kind: String,
    pub connection: ConnectionInput,
    pub db_name: String,
    pub max_connections: i64,
    pub max_rows: i64,
    pub max_bytes: i64,
    pub query_timeout_ms: i64,
    pub is_active: bool,
}

/// The connection as the five columns it is stored in.
struct ConnectionColumns<'a> {
    env_url_key: Option<&'a str>,
    host: Option<&'a str>,
    port: Option<i64>,
    user: Option<&'a str>,
    password: Option<&'a [u8]>,
}

impl ConnectionInput {
    fn columns(&self) -> ConnectionColumns<'_> {
        match self {
            Self::EnvUrl(key) => ConnectionColumns {
                env_url_key: Some(key),
                host: None,
                port: None,
                user: None,
                password: None,
            },
            Self::Fields {
                host,
                port,
                user,
                password,
            } => ConnectionColumns {
                env_url_key: None,
                host: Some(host),
                port: Some(*port),
                user: Some(user),
                password: password.as_ref().map(SealedPassword::as_bytes),
            },
        }
    }
}

/// A duplicate `slug` or `env_url_key` is a `Conflict`.
pub async fn create(pool: &SqlitePool, input: &ProjectInput) -> Result<Project, StoreError> {
    let c = input.connection.columns();
    let project = sqlx::query_as(
        "INSERT INTO projects (name, slug, kind, env_url_key, db_host, db_port, db_user, \
         db_password_enc, db_name, max_connections, max_rows, max_bytes, query_timeout_ms, \
         is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(&input.name)
    .bind(&input.slug)
    .bind(&input.kind)
    .bind(c.env_url_key)
    .bind(c.host)
    .bind(c.port)
    .bind(c.user)
    .bind(c.password)
    .bind(&input.db_name)
    .bind(input.max_connections)
    .bind(input.max_rows)
    .bind(input.max_bytes)
    .bind(input.query_timeout_ms)
    .bind(input.is_active)
    .fetch_one(pool)
    .await?;
    Ok(project)
}

/// Switching to `EnvUrl` clears the stored connection and password. Saving
/// `Fields` without a password keeps the one already stored.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    input: &ProjectInput,
) -> Result<Project, StoreError> {
    let c = input.connection.columns();
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let old = get(&mut *tx, id).await?;
    // Suspend while the assistant policies still identify the affected sessions.
    // Updating the project clears those policies even for a display-only edit.
    let suspended = suspend_changed_source(&mut tx, &old, input, &c).await?;
    let updated: Project = sqlx::query_as(
        "UPDATE projects SET name = ?1, slug = ?2, kind = ?3, env_url_key = ?4, db_host = ?5, \
         db_port = ?6, db_user = ?7, \
         db_password_enc = CASE WHEN ?5 IS NULL THEN NULL ELSE COALESCE(?8, db_password_enc) END, \
         db_name = ?9, max_connections = ?10, max_rows = ?11, max_bytes = ?12, \
         query_timeout_ms = ?13, is_active = ?14 WHERE id = ?15 RETURNING *",
    )
    .bind(&input.name)
    .bind(&input.slug)
    .bind(&input.kind)
    .bind(c.env_url_key)
    .bind(c.host)
    .bind(c.port)
    .bind(c.user)
    .bind(c.password)
    .bind(&input.db_name)
    .bind(input.max_connections)
    .bind(input.max_rows)
    .bind(input.max_bytes)
    .bind(input.query_timeout_ms)
    .bind(input.is_active)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;

    if !suspended && old.is_active != updated.is_active {
        permissions::advance_revision(&mut tx).await?;
    }
    tx.commit().await?;
    Ok(updated)
}

async fn suspend_changed_source(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    old: &Project,
    input: &ProjectInput,
    c: &ConnectionColumns<'_>,
) -> Result<bool, StoreError> {
    if old.kind == input.kind
        && old.db_name == input.db_name
        && old.env_url_key.as_deref() == c.env_url_key
        && old.db_host.as_deref() == c.host
        && old.db_port == c.port
        && old.db_user.as_deref() == c.user
        && c.password.is_none()
    {
        return Ok(false);
    }
    let revision =
        sqlx::query_scalar("SELECT source_revision FROM field_sources WHERE project_id = ?")
            .bind(old.id)
            .fetch_optional(&mut **tx)
            .await?;
    let Some(revision) = revision else {
        // A password change or a restored endpoint can leave the preview identical.
        // Activity changes already invalidate writes through the access revision.
        if old.is_active == input.is_active {
            let result = sqlx::query(
                "UPDATE field_state SET lock_revision = lock_revision + 1 WHERE id = 1",
            )
            .execute(&mut **tx)
            .await?;
            if result.rows_affected() != 1 {
                return Err(StoreError::Database(sqlx::Error::RowNotFound));
            }
        }
        return Ok(false);
    };
    origin::suspend_in(tx, old.id, revision).await?;
    Ok(true)
}

pub async fn get<'e>(pool: impl sqlx::SqliteExecutor<'e>, id: i64) -> Result<Project, StoreError> {
    sqlx::query_as("SELECT * FROM projects WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or(StoreError::NotFound)
}

pub async fn get_by_slug(pool: &SqlitePool, slug: &str) -> Result<Project, StoreError> {
    sqlx::query_as("SELECT * FROM projects WHERE slug = ?")
        .bind(slug)
        .fetch_optional(pool)
        .await?
        .ok_or(StoreError::NotFound)
}

pub async fn list(pool: &SqlitePool) -> Result<Vec<Project>, StoreError> {
    let projects = sqlx::query_as("SELECT * FROM projects ORDER BY name, id")
        .fetch_all(pool)
        .await?;
    Ok(projects)
}

/// A database that cards read from is `NotEmpty`. Its grants and query logs
/// go with it (`ON DELETE CASCADE`).
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let done = sqlx::query("DELETE FROM projects WHERE id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(restricted)?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    permissions::advance_revision(&mut tx).await?;
    tx.commit().await?;
    Ok(())
}
