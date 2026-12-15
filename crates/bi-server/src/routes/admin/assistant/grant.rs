use axum::Json;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode, header};
use axum_extra::extract::cookie::CookieJar;
use bi_store::models::Project;
use bi_store::repos::assistant::{self, Operation, Policy, Scope};
use bi_store::repos::{edit_reviews, projects};
use serde::{Deserialize, Serialize};

use super::{Access, digest, policy, session};
use crate::auth::{CurrentUser, new_session_id, stored_id};
use crate::error::AppError;
use crate::routes::input::{JsonBody, require};
use crate::state::AppState;

#[derive(Serialize)]
struct Catalog {
    link: String,
    fields: Vec<Shared>,
}

#[derive(Serialize)]
pub(super) struct Options {
    revision: String,
    fields: Vec<Shared>,
    linked: bool,
}

#[derive(Serialize)]
struct Shared {
    label: String,
    operation: Operation,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Selection {
    revision: String,
    fields: Vec<usize>,
}

#[derive(Serialize)]
pub(super) struct Issued {
    token: String,
}

async fn allowed(auth: &mut Access) -> Result<Option<(Policy, Project)>, AppError> {
    let Some(p) = assistant::policy(&mut *auth.tx, auth.user.user.role_id).await? else {
        return Ok(None);
    };
    policy::validate(&p)?;
    if !auth.user.writes_sql(p.project_id) || !auth.user.access().builds(p.folder_id) {
        return Ok(None);
    }
    let db = projects::get(&mut *auth.tx, p.project_id).await?;
    Ok(db.is_active.then_some((p, db)))
}

pub(super) async fn options(
    _user: CurrentUser,
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<Json<Option<Options>>, AppError> {
    let mut auth = Access::browser(&state, &jar).await?;
    let Some((p, _)) = allowed(&mut auth).await? else {
        return Ok(Json(None));
    };
    let linked = assistant::scope(&mut auth.tx, &auth.session)
        .await?
        .is_some();
    let revision = digest(&(auth.user.user.role_id, &p))?;
    let fields = p
        .fields
        .into_iter()
        .map(|f| Shared {
            label: f.label,
            operation: f.operation,
        })
        .collect();
    Ok(Json(Some(Options {
        revision,
        fields,
        linked,
    })))
}

fn selected(p: &Policy, fields: &[usize]) -> Result<(), AppError> {
    require(fields.len() <= p.fields.len() && fields.windows(2).all(|pair| pair[0] < pair[1]))?;
    require(fields.iter().all(|&id| id < p.fields.len()))?;
    require(
        fields
            .iter()
            .any(|&id| !policy::dimension(p.fields[id].operation)),
    )
}

pub(super) async fn issue(
    _user: CurrentUser,
    State(state): State<AppState>,
    jar: CookieJar,
    JsonBody(input): JsonBody<Selection>,
) -> Result<Json<Issued>, AppError> {
    let mut auth = Access::browser(&state, &jar).await?;
    let (p, _) = allowed(&mut auth).await?.ok_or(AppError::Forbidden)?;
    let role_id = auth.user.user.role_id;
    if digest(&(role_id, &p))? != input.revision {
        return Err(AppError::Conflict);
    }
    selected(&p, &input.fields)?;
    let scope = Scope {
        link: new_session_id()?,
        role_id,
        policy_hash: input.revision,
        fields: input.fields,
    };
    let token = format!("mja_{}", new_session_id()?);
    assistant::issue(&mut auth.tx, &auth.session, &stored_id(&token), &scope).await?;
    auth.commit().await?;
    Ok(Json(Issued { token }))
}

pub(super) async fn revoke(
    user: CurrentUser,
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<StatusCode, AppError> {
    super::audit(&user.0);
    assistant::revoke(&state.pool, &session(&jar)?).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub(super) struct Bound {
    pub(super) scope: Scope,
    pub(super) policy: Policy,
    pub(super) db: Project,
}

pub(super) async fn bound(auth: &mut Access) -> Result<Bound, AppError> {
    let scope = assistant::scope(&mut auth.tx, &auth.session)
        .await?
        .ok_or(AppError::Forbidden)?;
    let (policy, db) = allowed(auth).await?.ok_or(AppError::Forbidden)?;
    if scope.role_id != auth.user.user.role_id
        || digest(&(scope.role_id, &policy))? != scope.policy_hash
    {
        return Err(AppError::Forbidden);
    }
    selected(&policy, &scope.fields)?;
    Ok(Bound { scope, policy, db })
}

pub(super) async fn catalog(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<impl Serialize>, AppError> {
    let token = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .filter(|s| s.starts_with("mja_") && s.len() == 68)
        .ok_or(AppError::Unauthenticated)?;
    let mut tx = edit_reviews::begin(&state.pool).await?;
    let (id, calls) = assistant::charge(&mut tx, &stored_id(token))
        .await?
        .ok_or(AppError::Unauthenticated)?;
    if calls > 60 {
        return Err(AppError::RateLimited { retry_after: 60 });
    }
    let mut auth = Access::load(tx, id).await?;
    let Bound { scope, policy, .. } = bound(&mut auth).await?;
    let fields = scope
        .fields
        .iter()
        .map(|&id| {
            let f = &policy.fields[id];
            Shared {
                label: f.label.to_owned(),
                operation: f.operation,
            }
        })
        .collect();
    let body = Catalog {
        link: scope.link,
        fields,
    };
    auth.commit().await?;
    Ok(Json(body))
}
