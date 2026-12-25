//! Users. Each is read through `user_accounts`, which takes what they are from
//! the one role they hold, and each is written with that role in the same
//! transaction, so none is ever left without one.

use sqlx::{Sqlite, SqliteExecutor, SqlitePool, Transaction};

use crate::error::{StoreError, invalid_reference};
use crate::models::User;
use crate::repos::permissions::advance_revision;
use crate::repos::{roles, sessions};

/// Creates a user holding `role_id`. The email is stored lowercased; the
/// column is also `COLLATE NOCASE`, so a different case of an existing email
/// is a `Conflict`. A role that does not exist is `InvalidInput`.
pub async fn create(
    pool: &SqlitePool,
    email: &str,
    name: &str,
    role_id: i64,
) -> Result<User, StoreError> {
    let mut tx = pool.begin().await?;
    let id = insert(&mut tx, email, name, None).await?;
    assign(&mut tx, id, role_id).await?;
    commit_new_user(tx, id).await
}

/// `create` on the admin role, for the recovery command.
pub async fn create_admin(pool: &SqlitePool, email: &str, name: &str) -> Result<User, StoreError> {
    let mut tx = pool.begin().await?;
    let id = insert(&mut tx, email, name, None).await?;
    assign_admin(&mut tx, id).await?;
    commit_new_user(tx, id).await
}

/// Creates the account of a person who signed in with an identity provider and
/// has none, bound to that identity and holding the empty viewer role. It is
/// never the admin's. `None` when the role grants something (see
/// `roles::sign_in_role`), and nothing is written then. An email or an
/// identity that is taken is a `Conflict`: `BEGIN IMMEDIATE` takes the write
/// lock first, so two first sign-ins of one person run one after the other and
/// the second meets the unique index.
pub async fn create_from_sign_in(
    pool: &SqlitePool,
    email: &str,
    name: &str,
    issuer: &str,
    sub: &str,
) -> Result<Option<User>, StoreError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let Some(role_id) = roles::sign_in_role(&mut tx).await? else {
        return Ok(None);
    };
    let id: i64 = sqlx::query_scalar(
        "INSERT INTO users (email, name, oidc_issuer, oidc_sub, joined_by_sign_in) \
         VALUES (?, ?, ?, ?, 1) RETURNING id",
    )
    .bind(email.to_lowercase())
    .bind(name)
    .bind(issuer)
    .bind(sub)
    .fetch_one(&mut *tx)
    .await?;
    assign(&mut tx, id, role_id).await?;
    commit_new_user(tx, id).await.map(Some)
}

async fn commit_new_user(mut tx: Transaction<'_, Sqlite>, id: i64) -> Result<User, StoreError> {
    advance_revision(&mut tx).await?;
    let user = read(&mut *tx, id).await?;
    tx.commit().await?;
    Ok(user)
}

async fn insert(
    tx: &mut Transaction<'_, Sqlite>,
    email: &str,
    name: &str,
    hash: Option<&str>,
) -> Result<i64, StoreError> {
    let id = sqlx::query_scalar(
        "INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?) RETURNING id",
    )
    .bind(email.to_lowercase())
    .bind(name)
    .bind(hash)
    .fetch_one(&mut **tx)
    .await?;
    Ok(id)
}

/// Gives a user that holds no role the role `role_id`.
async fn assign(
    tx: &mut Transaction<'_, Sqlite>,
    user_id: i64,
    role_id: i64,
) -> Result<(), StoreError> {
    sqlx::query("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)")
        .bind(user_id)
        .bind(role_id)
        .execute(&mut **tx)
        .await
        .map_err(invalid_reference)?;
    Ok(())
}

async fn assign_admin(tx: &mut Transaction<'_, Sqlite>, user_id: i64) -> Result<(), StoreError> {
    let done = sqlx::query(
        "INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE is_admin = 1",
    )
    .bind(user_id)
    .execute(&mut **tx)
    .await?;
    // The admin role cannot be deleted; without it nothing is created.
    if done.rows_affected() == 0 {
        return Err(StoreError::InvalidInput);
    }
    Ok(())
}

async fn read<'e>(executor: impl SqliteExecutor<'e>, id: i64) -> Result<User, StoreError> {
    sqlx::query_as("SELECT * FROM user_accounts WHERE id = ?")
        .bind(id)
        .fetch_optional(executor)
        .await?
        .ok_or(StoreError::NotFound)
}

pub async fn get(pool: &SqlitePool, id: i64) -> Result<User, StoreError> {
    read(pool, id).await
}

pub async fn find_by_email(pool: &SqlitePool, email: &str) -> Result<Option<User>, StoreError> {
    let user = sqlx::query_as("SELECT * FROM user_accounts WHERE email = ?")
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
    let user = sqlx::query_as("SELECT * FROM user_accounts WHERE oidc_issuer = ? AND oidc_sub = ?")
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
    let done = sqlx::query(
        "UPDATE users SET oidc_issuer = ?, oidc_sub = ?, updated_at = datetime('now') \
         WHERE id = ? AND oidc_sub IS NULL",
    )
    .bind(issuer)
    .bind(sub)
    .bind(id)
    .execute(pool)
    .await?;
    if done.rows_affected() == 0 {
        return match exists(pool, id).await? {
            true => Err(StoreError::Conflict),
            false => Err(StoreError::NotFound),
        };
    }
    get(pool, id).await
}

pub async fn list(pool: &SqlitePool) -> Result<Vec<User>, StoreError> {
    let users = sqlx::query_as("SELECT * FROM user_accounts ORDER BY email")
        .fetch_all(pool)
        .await?;
    Ok(users)
}

/// Updates the role and active status atomically. Deactivation ends all
/// sessions so reactivating the account requires a fresh sign-in.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    role_id: i64,
    is_active: bool,
) -> Result<User, StoreError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let (was_active, previous_role): (bool, i64) =
        sqlx::query_as("SELECT is_active, role_id FROM user_accounts WHERE id = ?")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or(StoreError::NotFound)?;
    sqlx::query("UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?")
        .bind(is_active)
        .bind(id)
        .execute(&mut *tx)
        .await?;
    // Older installations may still have sessions for an inactive account.
    if !is_active || !was_active {
        end_sessions(&mut tx, id, None).await?;
    }
    sqlx::query("DELETE FROM user_roles WHERE user_id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    assign(&mut tx, id, role_id).await?;
    if previous_role != role_id || was_active != is_active {
        advance_revision(&mut tx).await?;
    }
    let user = read(&mut *tx, id).await?;
    tx.commit().await?;
    Ok(user)
}

/// Keeps the name the identity provider reports, refreshed at sign-in.
pub async fn update_name(pool: &SqlitePool, id: i64, name: &str) -> Result<User, StoreError> {
    sqlx::query("UPDATE users SET name = ?, updated_at = datetime('now') WHERE id = ?")
        .bind(name)
        .bind(id)
        .execute(pool)
        .await?;
    get(pool, id).await
}

/// Frees a user for a new OIDC identity, and ends their sessions in the same
/// transaction: a session must not outlive the identity it was opened with.
pub async fn unlink_oidc(pool: &SqlitePool, id: i64) -> Result<User, StoreError> {
    let mut tx = pool.begin().await?;
    sqlx::query(
        "UPDATE users SET oidc_issuer = NULL, oidc_sub = NULL, updated_at = datetime('now') \
         WHERE id = ?",
    )
    .bind(id)
    .execute(&mut *tx)
    .await?;
    end_sessions(&mut tx, id, None).await?;
    let user = read(&mut *tx, id).await?;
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
    sqlx::query("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?")
        .bind(hash)
        .bind(id)
        .execute(&mut *tx)
        .await?;
    end_sessions(&mut tx, id, keep_session).await?;
    let user = read(&mut *tx, id).await?;
    tx.commit().await?;
    Ok(user)
}

/// What became of a person's own password change.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PasswordReplaced {
    Done,
    /// The session that asked is over.
    SessionEnded,
    /// The account was disabled or its password set again since it was read.
    Stale,
}

/// `set_password_hash` for the holder of `session`, only while the stored hash
/// is still `verified`: a reset by an admin during the request must win.
pub async fn replace_password_hash(
    pool: &SqlitePool,
    id: i64,
    verified: &str,
    hash: &str,
    session: &str,
) -> Result<PasswordReplaced, StoreError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let asking = sessions::find_active(&mut *tx, session).await?;
    if asking.is_none_or(|asking| asking.user.id != id) {
        return Ok(PasswordReplaced::SessionEnded);
    }
    let done = sqlx::query(
        "UPDATE users SET password_hash = ?, updated_at = datetime('now') \
         WHERE id = ? AND password_hash = ? AND is_active = 1",
    )
    .bind(hash)
    .bind(id)
    .bind(verified)
    .execute(&mut *tx)
    .await?;
    if done.rows_affected() == 0 {
        return Ok(PasswordReplaced::Stale);
    }
    end_sessions(&mut tx, id, Some(session)).await?;
    tx.commit().await?;
    Ok(PasswordReplaced::Done)
}

async fn end_sessions(
    tx: &mut Transaction<'_, Sqlite>,
    user_id: i64,
    keep_session: Option<&str>,
) -> Result<(), StoreError> {
    sqlx::query("DELETE FROM sessions WHERE user_id = ?1 AND (?2 IS NULL OR id <> ?2)")
        .bind(user_id)
        .bind(keep_session)
        .execute(&mut **tx)
        .await?;
    Ok(())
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
    let id = insert(&mut tx, email, name, Some(hash)).await?;
    assign_admin(&mut tx, id).await?;
    commit_new_user(tx, id).await.map(Some)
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
