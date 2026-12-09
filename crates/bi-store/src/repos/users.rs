use sqlx::SqlitePool;

use crate::error::{StoreError, invalid_reference};
use crate::models::{Role, User};

/// Creates a user with no written role. The email is stored lowercased; the
/// column is also `COLLATE NOCASE`, so a different case of an existing email
/// is a `Conflict`.
pub async fn create(
    pool: &SqlitePool,
    email: &str,
    name: &str,
    role: Role,
) -> Result<User, StoreError> {
    create_with_role(pool, email, name, role, None).await
}

/// `create` with the written role a viewer may hold. An admin with one, or a
/// role that does not exist, is `InvalidInput`.
pub async fn create_with_role(
    pool: &SqlitePool,
    email: &str,
    name: &str,
    role: Role,
    role_id: Option<i64>,
) -> Result<User, StoreError> {
    sqlx::query_as("INSERT INTO users (email, name, role, role_id) VALUES (?, ?, ?, ?) RETURNING *")
        .bind(email.to_lowercase())
        .bind(name)
        .bind(role)
        .bind(role_id)
        .fetch_one(pool)
        .await
        .map_err(invalid_reference)
}

pub async fn get(pool: &SqlitePool, id: i64) -> Result<User, StoreError> {
    let user: Option<User> = sqlx::query_as("SELECT * FROM users WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?;
    user.ok_or(StoreError::NotFound)
}

pub async fn find_by_email(pool: &SqlitePool, email: &str) -> Result<Option<User>, StoreError> {
    let user = sqlx::query_as("SELECT * FROM users WHERE email = ?")
        .bind(email.to_lowercase())
        .fetch_optional(pool)
        .await?;
    Ok(user)
}

pub async fn find_by_oidc(
    pool: &SqlitePool,
    issuer: &str,
    sub: &str,
) -> Result<Option<User>, StoreError> {
    let user = sqlx::query_as("SELECT * FROM users WHERE oidc_issuer = ? AND oidc_sub = ?")
        .bind(issuer)
        .bind(sub)
        .fetch_optional(pool)
        .await?;
    Ok(user)
}

/// Binds an OIDC identity to a user that has none yet. A user already bound
/// (to any `sub`), or an identity already bound to another user, is a
/// `Conflict`: an email must never move silently to a second account.
pub async fn link_oidc(
    pool: &SqlitePool,
    id: i64,
    issuer: &str,
    sub: &str,
) -> Result<User, StoreError> {
    let linked: Option<User> = sqlx::query_as(
        "UPDATE users SET oidc_issuer = ?, oidc_sub = ?, updated_at = datetime('now') \
         WHERE id = ? AND oidc_sub IS NULL RETURNING *",
    )
    .bind(issuer)
    .bind(sub)
    .bind(id)
    .fetch_optional(pool)
    .await?;
    match linked {
        Some(user) => Ok(user),
        None if exists(pool, id).await? => Err(StoreError::Conflict),
        None => Err(StoreError::NotFound),
    }
}

pub async fn list(pool: &SqlitePool) -> Result<Vec<User>, StoreError> {
    let users = sqlx::query_as("SELECT * FROM users ORDER BY email")
        .fetch_all(pool)
        .await?;
    Ok(users)
}

/// Replaces the role, the written role and whether the user is active, all in
/// one statement. Refuses a written role as `create_with_role` does.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    role: Role,
    is_active: bool,
    role_id: Option<i64>,
) -> Result<User, StoreError> {
    sqlx::query_as(
        "UPDATE users SET role = ?, is_active = ?, role_id = ?, updated_at = datetime('now') \
         WHERE id = ? RETURNING *",
    )
    .bind(role)
    .bind(is_active)
    .bind(role_id)
    .bind(id)
    .fetch_optional(pool)
    .await
    .map_err(invalid_reference)?
    .ok_or(StoreError::NotFound)
}

/// Keeps the name the identity provider reports, refreshed at sign-in.
pub async fn update_name(pool: &SqlitePool, id: i64, name: &str) -> Result<User, StoreError> {
    sqlx::query_as(
        "UPDATE users SET name = ?, updated_at = datetime('now') WHERE id = ? RETURNING *",
    )
    .bind(name)
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or(StoreError::NotFound)
}

/// Frees a user for a new OIDC identity, and ends their sessions in the same
/// transaction: a session must not outlive the identity it was opened with.
pub async fn unlink_oidc(pool: &SqlitePool, id: i64) -> Result<User, StoreError> {
    let mut tx = pool.begin().await?;
    let user = sqlx::query_as(
        "UPDATE users SET oidc_issuer = NULL, oidc_sub = NULL, updated_at = datetime('now') \
         WHERE id = ? RETURNING *",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    sqlx::query("DELETE FROM sessions WHERE user_id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(user)
}

/// Stores a password hash and ends the user's sessions except `keep_session`
/// (the stored id of the session that asked), in one transaction: a session
/// opened with the old password must not outlive it.
pub async fn set_password_hash(
    pool: &SqlitePool,
    id: i64,
    hash: &str,
    keep_session: Option<&str>,
) -> Result<User, StoreError> {
    let mut tx = pool.begin().await?;
    let user = sqlx::query_as(
        "UPDATE users SET password_hash = ?, updated_at = datetime('now') \
         WHERE id = ? RETURNING *",
    )
    .bind(hash)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    sqlx::query("DELETE FROM sessions WHERE user_id = ? AND id IS NOT ?")
        .bind(id)
        .bind(keep_session)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(user)
}

/// Creates the first admin, with a password, only while no user exists.
/// `BEGIN IMMEDIATE` takes the write lock before the emptiness check, so two
/// concurrent calls cannot both see an empty table; the loser gets `None`.
pub async fn create_first_admin(
    pool: &SqlitePool,
    email: &str,
    name: &str,
    hash: &str,
) -> Result<Option<User>, StoreError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let any: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM users)")
        .fetch_one(&mut *tx)
        .await?;
    if any {
        return Ok(None);
    }
    let user = sqlx::query_as(
        "INSERT INTO users (email, name, role, password_hash) VALUES (?, ?, 'admin', ?) RETURNING *",
    )
    .bind(email.to_lowercase())
    .bind(name)
    .bind(hash)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Some(user))
}

/// Whether no user exists yet: the state in which first-run setup is open.
pub async fn is_empty(pool: &SqlitePool) -> Result<bool, StoreError> {
    let any: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM users)")
        .fetch_one(pool)
        .await?;
    Ok(!any)
}

async fn exists(pool: &SqlitePool, id: i64) -> Result<bool, StoreError> {
    let found = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM users WHERE id = ?)")
        .bind(id)
        .fetch_one(pool)
        .await?;
    Ok(found)
}
