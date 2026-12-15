use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use axum_extra::extract::cookie::CookieJar;
use bi_store::repos::assistant::{self, Operation, Policy};
use bi_store::repos::{folders, projects};
use serde::Deserialize;
use std::collections::HashSet;

use super::Access;
use crate::auth::AdminUser;
use crate::error::AppError;
use crate::routes::input::{JsonBody, PathParams, require};
use crate::state::AppState;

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
    let mut auth = Access::browser(&state, &jar).await?;
    if !auth.user.is_admin() {
        return Err(AppError::Forbidden);
    }
    if let Some(policy) = change.policy.as_ref() {
        validate(policy)?;
        require(
            projects::get(&mut *auth.tx, policy.project_id)
                .await?
                .is_active,
        )?;
        require(
            folders::tree(&mut *auth.tx)
                .await?
                .get(policy.folder_id)
                .is_some(),
        )?;
    }
    assistant::replace(&mut auth.tx, id, change.policy.as_ref()).await?;
    auth.commit().await?;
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
