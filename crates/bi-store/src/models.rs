//! Row types. Every table maps to its struct here and nowhere else.
//!
//! Timestamps are UTC, stored as SQLite text (`YYYY-MM-DD HH:MM:SS`) so they
//! compare correctly against `datetime('now')`.

use sqlx::FromRow;
use sqlx::types::chrono::NaiveDateTime;

use crate::error::StoreError;
use crate::json_fields::{self, DashboardFilter};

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

#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct Project {
    pub id: i64,
    pub name: String,
    pub slug: String,
    /// Kept as text: the engine decides which kinds it supports.
    pub kind: String,
    pub env_url_key: String,
    pub db_name: String,
    pub max_connections: i64,
    pub max_rows: i64,
    pub max_bytes: i64,
    pub query_timeout_ms: i64,
    pub is_active: bool,
    pub created_at: NaiveDateTime,
}

#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct Folder {
    pub id: i64,
    pub project_id: i64,
    pub name: String,
    pub sort_order: i64,
    pub created_at: NaiveDateTime,
}

#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct ProjectPermission {
    pub user_id: i64,
    pub project_id: i64,
    pub all_folders: bool,
    pub can_browse_tables: bool,
}

/// A `folder_permissions` row with its folder's project, which the
/// visibility rule needs to match it against `project_permissions`.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct FolderPermission {
    pub user_id: i64,
    pub folder_id: i64,
    pub project_id: i64,
}

/// Everything granted to one user, as stored.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UserPermissions {
    pub projects: Vec<ProjectPermission>,
    pub folders: Vec<FolderPermission>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Dashboard {
    pub id: i64,
    pub folder_id: i64,
    pub title: String,
    pub description: String,
    pub filters: Vec<DashboardFilter>,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

/// A `dashboards` row as stored; `filters_json` becomes `Dashboard::filters`.
#[derive(FromRow)]
pub(crate) struct DashboardRow {
    id: i64,
    folder_id: i64,
    title: String,
    description: String,
    filters_json: String,
    created_at: NaiveDateTime,
    updated_at: NaiveDateTime,
}

impl TryFrom<DashboardRow> for Dashboard {
    type Error = StoreError;

    fn try_from(row: DashboardRow) -> Result<Self, StoreError> {
        Ok(Self {
            id: row.id,
            folder_id: row.folder_id,
            title: row.title,
            description: row.description,
            filters: json_fields::decode(&row.filters_json)?,
            created_at: row.created_at,
            updated_at: row.updated_at,
        })
    }
}

/// What the workspace tree shows of a dashboard.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct DashboardSummary {
    pub id: i64,
    pub title: String,
}
