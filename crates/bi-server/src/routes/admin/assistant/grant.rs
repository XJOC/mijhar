use axum::Json;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode, header};
use axum_extra::extract::cookie::CookieJar;
use bi_store::models::Project;
use bi_store::repos::assistant::{self, LinkState, Operation, Policy, Scope};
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
    expired: bool,
    grant: Option<Grant>,
}

#[derive(Serialize)]
struct Grant {
    generation: String,
    remaining_seconds: i64,
    catalog_used: bool,
    fields: Vec<usize>,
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
    generation: String,
}

pub(super) struct Eligible {
    policy: Policy,
    db: Project,
    state: LinkState,
    revision: String,
}

// BuildUser cannot be constructed after the last build grant is lost.
pub(super) async fn lost_build(
    conn: &mut sqlx::SqliteConnection,
    role: i64,
) -> Result<(), AppError> {
    let policy = assistant::policy(&mut *conn, role)
        .await?
        .ok_or(AppError::Forbidden)?;
    if policy::rights(conn, role, policy.project_id)
        .await?
        .source_revision
        .is_none()
    {
        return Err(AppError::Forbidden);
    }
    assistant::replace(conn, role, None).await?;
    Ok(())
}

pub(super) async fn allowed(
    conn: &mut sqlx::SqliteConnection,
    user: &crate::routes::build::BuildUser,
    session: &str,
) -> Result<Option<Eligible>, AppError> {
    let role = user.user.role_id;
    let Some(policy) = assistant::policy(&mut *conn, role).await? else {
        return Ok(None);
    };
    policy::validate(&policy)?;
    let rights = policy::rights(conn, role, policy.project_id).await?;
    let db = projects::get(&mut *conn, policy.project_id).await?;
    if !db.is_active
        || !rights.permits_sql()
        || !user.writes_sql(policy.project_id)
        || !user.access().builds(policy.folder_id)
    {
        if rights.source_revision.is_some() {
            // The policy trigger clears every session's selection and review for this role.
            assistant::replace(conn, role, None).await?;
        }
        return Ok(None);
    }
    let revision = digest(&(role, &policy, rights.mode, rights.source_revision))?;
    let mut state = assistant::scope(conn, session).await?;
    if let LinkState::Active { scope, .. } = &state
        && validate_scope(scope, &policy, role, &revision).is_err()
    {
        assistant::revoke(conn, session).await?;
        state = LinkState::Inactive;
    }
    Ok(Some(Eligible {
        state,
        policy,
        db,
        revision,
    }))
}

pub(super) async fn options(
    _user: CurrentUser,
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<Json<Option<Options>>, AppError> {
    let Some(mut auth) =
        Access::open(edit_reviews::begin(&state.pool).await?, session(&jar)?).await?
    else {
        return Ok(Json(None));
    };
    let Eligible {
        policy: p,
        revision,
        state,
        ..
    } = auth.eligible.take().ok_or(AppError::Forbidden)?;
    auth.commit().await?;
    let expired = matches!(state, LinkState::Expired);
    let grant = if let LinkState::Active {
        scope,
        remaining_seconds,
        catalog_used,
    } = state
    {
        Some(Grant {
            generation: digest(&scope.link)?,
            remaining_seconds,
            catalog_used,
            fields: scope.fields,
        })
    } else {
        None
    };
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
        linked: grant.is_some(),
        expired,
        grant,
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
    let mut auth = Access::open(edit_reviews::begin(&state.pool).await?, session(&jar)?)
        .await?
        .ok_or(AppError::Forbidden)?;
    let Eligible {
        policy: p,
        revision,
        ..
    } = auth.eligible.take().ok_or(AppError::Forbidden)?;
    let role_id = auth.user.user.role_id;
    if revision != input.revision {
        auth.commit().await?;
        return Err(AppError::Conflict);
    }
    selected(&p, &input.fields)?;
    let scope = Scope {
        link: new_session_id()?,
        role_id,
        policy_hash: input.revision,
        fields: input.fields,
    };
    // Let the browser discard a replaced grant without exposing its proposal link on reload.
    let generation = digest(&scope.link)?;
    let token = format!("mja_{}", new_session_id()?);
    assistant::issue(&mut auth.tx, &auth.session, &stored_id(&token), &scope).await?;
    auth.commit().await?;
    Ok(Json(Issued { token, generation }))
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

fn validate_scope(
    scope: &Scope,
    policy: &Policy,
    role_id: i64,
    revision: &str,
) -> Result<(), AppError> {
    if scope.role_id != role_id || revision != scope.policy_hash {
        return Err(AppError::Forbidden);
    }
    selected(policy, &scope.fields)
}

pub(super) async fn linked(
    tx: sqlx::Transaction<'static, sqlx::Sqlite>,
    session: String,
) -> Result<Access, AppError> {
    let auth = Access::open(tx, session)
        .await?
        .ok_or(AppError::Forbidden)?;
    if !matches!(
        auth.eligible.as_ref().map(|e| &e.state),
        Some(LinkState::Active { .. })
    ) {
        auth.commit().await?;
        return Err(AppError::Forbidden);
    }
    Ok(auth)
}

pub(super) async fn bound(auth: &mut Access) -> Result<Bound, AppError> {
    let Some(Eligible {
        policy,
        db,
        state: LinkState::Active { scope, .. },
        ..
    }) = auth.eligible.take()
    else {
        return Err(AppError::Forbidden);
    };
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
    let mut auth = linked(tx, id).await?;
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
