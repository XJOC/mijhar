//! Row types. Every table maps to its struct here and nowhere else.
//!
//! Timestamps are UTC, stored as SQLite text (`YYYY-MM-DD HH:MM:SS`) so they
//! compare correctly against `datetime('now')`.

use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use sqlx::types::chrono::NaiveDateTime;

use crate::builder::BuilderDef;
use crate::error::StoreError;
use crate::json_fields::{self, DashboardFilter, VisualConfig};

#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type)]
#[sqlx(rename_all = "lowercase")]
pub enum Role {
    Admin,
    Viewer,
}

#[derive(Clone, PartialEq, Eq, FromRow)]
pub struct User {
    pub id: i64,
    pub email: String,
    pub name: String,
    pub oidc_issuer: Option<String>,
    pub oidc_sub: Option<String>,
    /// PHC string of an argon2id hash; `None` means no password sign-in.
    pub password_hash: Option<String>,
    pub role: Role,
    /// The written role of a viewer. `None` for an admin and for a viewer
    /// with only the built-in role.
    pub role_id: Option<i64>,
    pub is_active: bool,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

// Written by hand so the password hash can never reach a log line.
impl std::fmt::Debug for User {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("User")
            .field("id", &self.id)
            .field("email", &self.email)
            .field("name", &self.name)
            .field("oidc_issuer", &self.oidc_issuer)
            .field("oidc_sub", &self.oidc_sub)
            .field(
                "password_hash",
                &self.password_hash.as_ref().map(|_| "<redacted>"),
            )
            .field("role", &self.role)
            .field("role_id", &self.role_id)
            .field("is_active", &self.is_active)
            .field("created_at", &self.created_at)
            .field("updated_at", &self.updated_at)
            .finish()
    }
}

/// An unexpired session together with its active user.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct ActiveSession {
    pub expires_at: NaiveDateTime,
    #[sqlx(flatten)]
    pub user: User,
}

/// A project database password after the server encrypted it: the nonce, then
/// the ciphertext and its tag. The store only keeps the bytes; it never sees
/// the password or the key. `Debug` hides the bytes, so no log line or panic
/// message can carry them.
#[derive(Clone, PartialEq, Eq, sqlx::Type)]
#[sqlx(transparent)]
pub struct SealedPassword(Vec<u8>);

impl SealedPassword {
    pub fn new(bytes: Vec<u8>) -> Self {
        Self(bytes)
    }

    pub fn as_bytes(&self) -> &[u8] {
        &self.0
    }
}

impl std::fmt::Debug for SealedPassword {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("SealedPassword(..)")
    }
}

/// `env_url_key` and the `db_*` columns are two ways to reach the project
/// database; the schema allows exactly one of them to be set.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct Project {
    pub id: i64,
    pub name: String,
    pub slug: String,
    /// Kept as text: the engine decides which kinds it supports.
    pub kind: String,
    /// Name of the environment variable that holds the URL.
    pub env_url_key: Option<String>,
    pub db_host: Option<String>,
    pub db_port: Option<i64>,
    pub db_user: Option<String>,
    /// `None` until a password is entered.
    pub db_password_enc: Option<SealedPassword>,
    pub db_name: String,
    pub max_connections: i64,
    pub max_rows: i64,
    pub max_bytes: i64,
    pub query_timeout_ms: i64,
    pub is_active: bool,
    pub created_at: NaiveDateTime,
}

/// A folder without a parent is a project. Folders hold dashboards and
/// folders, and nothing about databases.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct Folder {
    pub id: i64,
    pub parent_id: Option<i64>,
    pub name: String,
    pub sort_order: i64,
    pub created_at: NaiveDateTime,
}

/// A `project_permissions` row: browsing the tables of one database.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct DatabasePermission {
    pub user_id: i64,
    pub project_id: i64,
}

/// A `folder_permissions` row: the folder and everything under it.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct FolderPermission {
    pub user_id: i64,
    pub folder_id: i64,
}

/// What one user is granted, as `repos::permissions` reads it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UserPermissions {
    pub folders: Vec<FolderPermission>,
    pub databases: Vec<DatabasePermission>,
    /// The folders of `folders` where the user builds, with everything under
    /// them. Only a written role gives this.
    pub build_folders: Vec<i64>,
}

/// How the cards of every dashboard are set apart: `Seamed` lets them touch
/// with a thin line between them, `Spaced` gives each a gap and its own frame.
/// One value for the whole organization (`repos::settings`). Serde names
/// match the API.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum Layout {
    Seamed,
    Spaced,
}

/// Whether charts take their first colours from the brand or from the fixed
/// palette. Serde names match the API.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum ChartMode {
    #[default]
    Follow,
    Fixed,
}

/// Which logo: the main one, or its variant for the dark theme.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum LogoSlot {
    Light,
    Dark,
}

/// A `brand_logos` row without its bytes.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct LogoMeta {
    pub slot: LogoSlot,
    pub mime: String,
    pub width: i64,
    pub height: i64,
    /// SHA-256 of the bytes in hex.
    pub hash: String,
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

/// The one list of widget types: `widgets.chart_type` has no `CHECK`, so a
/// stored value this enum does not know is an error when read, not a default.
/// Serde names match the API. `Text` and `Heading` are cards that carry a
/// `body` and never run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum ChartType {
    Kpi,
    Line,
    Bar,
    Area,
    Pie,
    Table,
    Hbar,
    Combo,
    Funnel,
    Gauge,
    Progress,
    Text,
    Heading,
}

impl ChartType {
    /// A card that carries its own `body` and never runs a query.
    pub fn is_text(self) -> bool {
        matches!(self, Self::Text | Self::Heading)
    }
}

/// A tab of a dashboard. Which tab holds a widget is `Widget::tab_id`.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct Tab {
    pub id: i64,
    pub dashboard_id: i64,
    pub name: String,
    pub position: i64,
}

/// A card's cell on the board's four columns, counted from 1: its inline
/// start and its top row (`repos::arrangement`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Place {
    pub col: i64,
    pub row: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Widget {
    pub id: i64,
    pub dashboard_id: i64,
    /// `None` on a dashboard without tabs; every widget has one on a dashboard with tabs.
    pub tab_id: Option<i64>,
    pub title: String,
    pub chart_type: ChartType,
    /// Stored as written; `bi-engine` checks it before it runs.
    pub sql_query: String,
    /// The text of a `Text` or `Heading` card, and `None` for every other type.
    pub body: Option<String>,
    pub visual_config: VisualConfig,
    /// The query behind a clicked mark, run with the mark's value as a
    /// condition; `None` means a click only filters the board.
    pub rows_sql: Option<String>,
    pub position: i64,
    pub width: i64,
    pub height: i64,
    /// `None` until its tab is arranged: the card then flows by `position`.
    pub place: Option<Place>,
    /// The database it reads from. `None` only on a text or heading card,
    /// which reads none.
    pub project_id: Option<i64>,
    /// The question the card was built from, kept beside its SQL. Only the
    /// `*_with_builder` reads fill it: every other read leaves the column
    /// unread and this `None`, since only an admin sees the definition.
    pub builder: Option<BuilderDef>,
    pub created_at: NaiveDateTime,
    pub updated_at: NaiveDateTime,
}

/// A `widgets` row as stored; `visual_config_json` becomes `Widget::visual_config`.
#[derive(FromRow)]
pub(crate) struct WidgetRow {
    id: i64,
    dashboard_id: i64,
    tab_id: Option<i64>,
    title: String,
    chart_type: ChartType,
    sql_query: String,
    body: Option<String>,
    visual_config_json: String,
    rows_sql: Option<String>,
    position: i64,
    width: i64,
    height: i64,
    grid_col: Option<i64>,
    grid_row: Option<i64>,
    project_id: Option<i64>,
    builder_json: Option<String>,
    created_at: NaiveDateTime,
    updated_at: NaiveDateTime,
}

impl TryFrom<WidgetRow> for Widget {
    type Error = StoreError;

    fn try_from(row: WidgetRow) -> Result<Self, StoreError> {
        Ok(Self {
            id: row.id,
            dashboard_id: row.dashboard_id,
            tab_id: row.tab_id,
            title: row.title,
            chart_type: row.chart_type,
            sql_query: row.sql_query,
            body: row.body,
            visual_config: json_fields::decode(&row.visual_config_json)?,
            rows_sql: row.rows_sql,
            position: row.position,
            width: row.width,
            height: row.height,
            place: row
                .grid_col
                .zip(row.grid_row)
                .map(|(col, row)| Place { col, row }),
            project_id: row.project_id,
            builder: row
                .builder_json
                .as_deref()
                .map(json_fields::decode)
                .transpose()?,
            created_at: row.created_at,
            updated_at: row.updated_at,
        })
    }
}

/// A widget with the folder of its dashboard, which decides who may see and
/// run it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WidgetInFolder {
    pub widget: Widget,
    pub folder_id: i64,
}

#[derive(FromRow)]
pub(crate) struct WidgetInFolderRow {
    #[sqlx(flatten)]
    widget: WidgetRow,
    folder_id: i64,
}

impl TryFrom<WidgetInFolderRow> for WidgetInFolder {
    type Error = StoreError;

    fn try_from(row: WidgetInFolderRow) -> Result<Self, StoreError> {
        Ok(Self {
            widget: row.widget.try_into()?,
            folder_id: row.folder_id,
        })
    }
}

/// The one list of query sources: `query_logs.source` has no `CHECK` since
/// `008_drill_share.sql`, so a new source is a variant here and no migration.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type)]
#[sqlx(rename_all = "lowercase")]
pub enum QuerySource {
    Dashboard,
    Explorer,
    Editor,
    Export,
    /// The rows behind a clicked mark.
    Drill,
    /// A run on behalf of a public link, which has no user.
    Public,
    /// A card of a scheduled report; no user ran it.
    Schedule,
    /// An alert's check; no user ran it.
    Alert,
}

/// Matches the `CHECK` on `query_logs.status`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type)]
#[sqlx(rename_all = "lowercase")]
pub enum QueryStatus {
    Ok,
    Error,
    Timeout,
    Blocked,
    Truncated,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn user_debug_hides_the_password_hash() {
        let at = NaiveDateTime::default();
        let user = User {
            id: 1,
            email: "a@x.com".into(),
            name: "A".into(),
            oidc_issuer: None,
            oidc_sub: None,
            password_hash: Some("$argon2id$secret-hash".into()),
            role: Role::Admin,
            role_id: None,
            is_active: true,
            created_at: at,
            updated_at: at,
        };
        let printed = format!("{user:?}");
        assert!(!printed.contains("argon2id"), "{printed}");
        assert!(printed.contains("<redacted>"));
    }
}
