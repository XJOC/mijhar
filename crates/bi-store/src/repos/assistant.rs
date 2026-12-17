//! Only the role owns physical names. A link stores a subset of field positions.
use serde::{Deserialize, Serialize};
use sqlx::{SqliteConnection, SqliteExecutor};

use crate::error::StoreError;
use crate::json_fields;

#[derive(Serialize, Deserialize, PartialEq, Eq, Clone, Copy)]
#[serde(rename_all = "snake_case")]
pub enum Operation {
    Sum,
    Average,
    Count,
    Group,
    Month,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Field {
    pub label: String,
    pub column: String,
    pub operation: Operation,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Policy {
    pub folder_id: i64,
    pub project_id: i64,
    pub table: String,
    pub fields: Vec<Field>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Scope {
    pub link: String,
    pub role_id: i64,
    pub policy_hash: String,
    pub fields: Vec<usize>,
}

pub async fn policy<'e>(
    conn: impl SqliteExecutor<'e>,
    role_id: i64,
) -> Result<Option<Policy>, StoreError> {
    let text: Option<String> =
        sqlx::query_scalar("SELECT assistant_policy FROM roles WHERE id = ?")
            .bind(role_id)
            .fetch_optional(conn)
            .await?
            .ok_or(StoreError::NotFound)?;
    text.as_deref().map(json_fields::decode).transpose()
}

pub async fn replace(
    conn: &mut SqliteConnection,
    role_id: i64,
    policy: Option<&Policy>,
) -> Result<(), StoreError> {
    let updated = sqlx::query("UPDATE roles SET assistant_policy = ? WHERE id = ?")
        .bind(policy.map(json_fields::encode).transpose()?)
        .bind(role_id)
        .execute(conn)
        .await?;
    if updated.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

pub async fn issue(
    conn: &mut SqliteConnection,
    session: &str,
    hash: &str,
    scope: &Scope,
) -> Result<(), StoreError> {
    sqlx::query(
        "UPDATE sessions SET assistant_hash = ?, assistant_scope = ?, assistant_review = NULL, \
         assistant_until = unixepoch() + 1800, assistant_calls = 0, assistant_window = unixepoch() \
         WHERE id = ?",
    )
    .bind(hash)
    .bind(json_fields::encode(scope)?)
    .bind(session)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn revoke<'e>(conn: impl SqliteExecutor<'e>, session: &str) -> Result<(), StoreError> {
    sqlx::query(
        "UPDATE sessions SET assistant_hash = NULL, assistant_scope = NULL, assistant_review = NULL \
         WHERE id = ?",
    )
    .bind(session)
    .execute(conn)
    .await?;
    Ok(())
}

pub enum LinkState {
    Inactive,
    Expired,
    Active {
        scope: Scope,
        remaining_seconds: i64,
        catalog_used: bool,
    },
}

pub async fn scope(conn: &mut SqliteConnection, session: &str) -> Result<LinkState, StoreError> {
    // A catalog charge commits only after the credential and permissions pass.
    let row: Option<(String, i64, bool)> = sqlx::query_as(
        "SELECT assistant_scope, min(assistant_until, unixepoch(expires_at)) - unixepoch(), \
         assistant_calls > 0 FROM sessions WHERE id = ? AND assistant_hash IS NOT NULL",
    )
    .bind(session)
    .fetch_optional(conn)
    .await?;
    let Some((text, remaining_seconds, catalog_used)) = row else {
        return Ok(LinkState::Inactive);
    };
    if remaining_seconds <= 0 {
        return Ok(LinkState::Expired);
    }
    Ok(LinkState::Active {
        scope: json_fields::decode(&text)?,
        remaining_seconds,
        catalog_used,
    })
}

/// The counter is shared by every process using this credential.
pub async fn charge(
    conn: &mut SqliteConnection,
    hash: &str,
) -> Result<Option<(String, i64)>, StoreError> {
    Ok(sqlx::query_as(
        "UPDATE sessions SET \
         assistant_calls = CASE WHEN assistant_window + 60 <= unixepoch() THEN 1 ELSE min(61, assistant_calls+1) END, \
         assistant_window = CASE WHEN assistant_window + 60 <= unixepoch() THEN unixepoch() ELSE assistant_window END \
         WHERE assistant_hash = ? AND assistant_until > unixepoch() \
         RETURNING id, assistant_calls",
    )
    .bind(hash)
    .fetch_optional(conn)
    .await?)
}

pub async fn review(
    conn: &mut SqliteConnection,
    session: &str,
    hash: &str,
) -> Result<(), StoreError> {
    sqlx::query(
        "UPDATE sessions SET assistant_review = ?, assistant_review_until = unixepoch() + 600 WHERE id = ?",
    )
    .bind(hash)
    .bind(session)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn approved(
    conn: &mut SqliteConnection,
    session: &str,
    hash: &str,
) -> Result<bool, StoreError> {
    Ok(sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM sessions WHERE id = ? AND assistant_review = ? \
         AND assistant_review_until > unixepoch() AND assistant_until > unixepoch())",
    )
    .bind(session)
    .bind(hash)
    .fetch_one(conn)
    .await?)
}

/// Move both keys within the publication transaction without extending approval.
pub async fn bind_receipt(
    conn: &mut SqliteConnection,
    session: &str,
    approved: &str,
    retry: &str,
    dashboard: i64,
    original: &str,
    receipt: &str,
) -> Result<(), StoreError> {
    let review = sqlx::query(
        "UPDATE sessions SET assistant_review = ? WHERE id = ? AND assistant_review = ?
         AND assistant_review_until > unixepoch() AND assistant_until > unixepoch()",
    )
    .bind(retry)
    .bind(session)
    .bind(approved)
    .execute(&mut *conn)
    .await?;
    if review.rows_affected() != 1 {
        return Err(StoreError::Conflict);
    }
    let saved = sqlx::query(
        "UPDATE draft_imports SET fingerprint = ? WHERE dashboard_id = ? AND fingerprint = ?",
    )
    .bind(receipt)
    .bind(dashboard)
    .bind(original)
    .execute(conn)
    .await?;
    if saved.rows_affected() != 1 {
        return Err(StoreError::Conflict);
    }
    Ok(())
}
