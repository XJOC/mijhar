use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum_extra::extract::cookie::CookieJar;
use bi_store::repos::assistant::{self, Operation, Policy};
use bi_store::repos::{folders, projects};
use serde::Deserialize;
use std::collections::HashSet;

use super::{Access, session};
use crate::auth::AdminUser;
use crate::error::AppError;
use crate::routes::input::{JsonBody, PathParams, require};
use crate::state::AppState;
use bi_store::StoreError;
use bi_store::repos::edit_reviews;
use sqlx::SqliteConnection;

pub(super) async fn read(
    admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Json<Option<Policy>>, AppError> {
    super::audit(&admin.0);
    Ok(Json(assistant::policy(&state.pool, id).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Change {
    #[serde(deserialize_with = "Option::deserialize")]
    policy: Option<Policy>,
}

pub(super) async fn update(
    _admin: AdminUser,
    State(state): State<AppState>,
    jar: CookieJar,
    PathParams(id): PathParams<i64>,
    JsonBody(change): JsonBody<Change>,
) -> Result<StatusCode, AppError> {
    let mut tx = edit_reviews::begin(&state.pool).await?;
    let auth = Access::identity(&mut tx, &session(&jar)?).await?;
    if !crate::rbac::is_admin(auth.role) {
        return Err(AppError::Forbidden);
    }
    if let Some(policy) = change.policy.as_ref() {
        validate(policy)?;
        let tree = folders::tree(&mut *tx).await?;
        let path = crate::rbac::grants_that_show(&tree, policy.folder_id);
        require(!path.is_empty() && projects::get(&mut *tx, policy.project_id).await?.is_active)?;
        let rights = rights(&mut tx, id, policy.project_id).await?;
        require(rights.permits_sql())?;
        if !rights.is_admin {
            let folders =
                serde_json::to_string(&path).map_err(|_| AppError::Internal("folder path"))?;
            let builds: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM role_folders WHERE role_id=? AND can_build=1
                 AND folder_id IN (SELECT value FROM json_each(?)))",
            )
            .bind(id)
            .bind(folders)
            .fetch_one(&mut *tx)
            .await
            .map_err(StoreError::from)?;
            require(builds)?;
        }
    }
    assistant::replace(&mut tx, id, change.policy.as_ref()).await?;
    tx.commit().await.map_err(StoreError::from)?;
    tracing::info!(
        target_role_id = id,
        enabled = change.policy.is_some(),
        "assistant policy updated"
    );
    Ok(StatusCode::NO_CONTENT)
}

pub(super) fn dimension(op: Operation) -> bool {
    matches!(op, Operation::Group | Operation::Month)
}

// Physical identifiers are a single quoted name. No qualified paths or expressions.
fn identifier(s: &str) -> bool {
    (1..=63).contains(&s.len())
        && s.trim() == s
        && s.chars()
            .all(|c| c.is_alphanumeric() || matches!(c, '_' | ' '))
}

pub(super) fn label(s: &str) -> bool {
    (1..=48).contains(&s.chars().count())
        && s.trim() == s
        && s.chars().any(char::is_alphanumeric)
        && s.chars()
            .all(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_' | '(' | ')' | '%' | '٪'))
}

pub(super) fn validate(policy: &Policy) -> Result<(), AppError> {
    require(identifier(&policy.table) && (1..=24).contains(&policy.fields.len()))?;
    let mut seen = HashSet::new();
    let mut has_metric = false;
    for f in &policy.fields {
        require(identifier(&f.column) && label(&f.label) && seen.insert(f.label.to_lowercase()))?;
        has_metric |= !dimension(f.operation);
    }
    require(has_metric)
}

// A policy can target a role with no users. Read the role itself in the write snapshot.
#[derive(sqlx::FromRow)]
pub(super) struct Rights {
    is_admin: bool,
    sql_grant: bool,
    pub(super) source_revision: Option<i64>,
    suspended: Option<i64>,
    pub(super) mode: Option<String>,
    no_selection: bool,
}

impl Rights {
    pub(super) fn permits_sql(&self) -> bool {
        let ready = match self.source_revision {
            None => self.mode.is_none(),
            Some(version) => {
                version > 0
                    && self.suspended == Some(0)
                    && (self.is_admin || (self.mode.as_deref() == Some("all") && self.no_selection))
            }
        };
        ready && (self.is_admin || self.sql_grant)
    }
}

pub(super) async fn rights(
    conn: &mut SqliteConnection,
    role: i64,
    project: i64,
) -> Result<Rights, AppError> {
    Ok(sqlx::query_as(
        "SELECT r.is_admin, rp.builder_only IS 0 AS sql_grant, fs.source_revision,
                fs.suspended, sc.mode, sc.selection_json IS NULL AS no_selection
         FROM roles r LEFT JOIN role_projects rp ON rp.role_id=r.id AND rp.project_id=?1
         LEFT JOIN field_sources fs ON fs.project_id=?1
         LEFT JOIN role_field_scopes sc ON sc.role_id=r.id AND sc.project_id=?1
         WHERE r.id=?2",
    )
    .bind(project)
    .bind(role)
    .fetch_optional(conn)
    .await
    .map_err(StoreError::from)?
    .ok_or(StoreError::NotFound)?)
}
