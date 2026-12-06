//! Row types. Every table maps to its struct here and nowhere else.
//!
//! Timestamps are UTC, stored as SQLite text (`YYYY-MM-DD HH:MM:SS`) so they
//! compare correctly against `datetime('now')`.

use sqlx::FromRow;
use sqlx::types::chrono::NaiveDateTime;

#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type)]
#[sqlx(rename_all = "lowercase")]
pub enum Role {
    Admin,
    Viewer,
}

#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct User {
    pub id: i64,
    pub email: String,
    pub name: String,
    pub oidc_issuer: Option<String>,
    pub oidc_sub: Option<String>,
    pub role: Role,
    pub is_active: bool,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

/// An unexpired session together with its active user.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct ActiveSession {
    pub expires_at: NaiveDateTime,
    #[sqlx(flatten)]
    pub user: User,
}
