use axum::Json;
use axum::extract::State;
use axum::response::{IntoResponse, Response};
use bi_engine::EngineError;
use bi_store::StoreError;
use bi_store::repos::permissions::selection::SelectedTable;
use serde::{Deserialize, Serialize};
use sqlx::SqliteConnection;

use super::model::{Draft, Impact, Preview, Snapshot};
use super::{Input, catalog, impact, input, plan, reviews, snapshot};
use crate::auth::AdminAccess;
use crate::error::AppError;
use crate::routes::input::{PathParams, QueryParams};
use crate::state::AppState;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Detail {
    role_id: Option<i64>,
}

pub(super) async fn settings(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    QueryParams(detail): QueryParams<Detail>,
) -> Result<Response, AppError> {
    let before = read(&state, id).await?;
    let body = snapshot::body(&before, detail.role_id)?;
    access
        .deliver(&state.pool, Json(body).into_response())
        .await
}

async fn read(state: &AppState, id: i64) -> Result<Snapshot, AppError> {
    let mut tx = state.pool.begin().await.map_err(StoreError::from)?;
    let before = snapshot::load(&mut tx, id).await?;
    tx.commit().await.map_err(StoreError::from)?;
    Ok(before)
}

pub(super) async fn source(state: &AppState, id: i64) -> Result<Snapshot, AppError> {
    let before = read(state, id).await?;
    if before.project.kind != "mysql" {
        return Err(EngineError::SourceKindUnsupported.into());
    }
    Ok(before)
}

// A catalog is valid only for the exact connection observed before the network read.
pub(super) async fn reload(
    conn: &mut SqliteConnection,
    prior: Snapshot,
) -> Result<Snapshot, AppError> {
    let current = snapshot::load(conn, prior.project.id).await?;
    if current.project != prior.project
        || current.source_revision != prior.source_revision
        || current.revision != prior.revision
        || current.write_revision != prior.write_revision
        || current.state != prior.state
    {
        return Err(AppError::Conflict);
    }
    Ok(current)
}

#[derive(Serialize)]
struct Choices {
    tables: Vec<SelectedTable>,
}

pub(super) async fn choices(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    let before = source(&state, id).await?;
    let catalog = catalog::fresh(&state, &access, &before).await?;
    let mut tx = state.pool.begin().await.map_err(StoreError::from)?;
    reload(&mut tx, before).await?;
    tx.commit().await.map_err(StoreError::from)?;
    access
        .deliver(
            &state.pool,
            Json(Choices {
                tables: catalog.tables,
            })
            .into_response(),
        )
        .await
}

#[derive(Serialize)]
struct Page {
    impact: Impact,
    #[serde(flatten)]
    ticket: reviews::Ticket,
}

pub(super) async fn preview(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    body: Input<Preview>,
) -> Result<Response, AppError> {
    let Preview {
        revision,
        roles,
        next,
    } = input(body)?;
    let owner = access.review_owner()?;
    let before = source(&state, id).await?;
    if revision != before.revision {
        return Err(AppError::Conflict);
    }
    let start = state
        .field_reviews
        .lock()
        .await
        .cursor(&owner, id, next.as_deref())?;
    let catalog = catalog::fresh(&state, &access, &before).await?;
    let mut tx = state.pool.begin().await.map_err(StoreError::from)?;
    let current = reload(&mut tx, before).await?;
    let plan = plan::build(current, &Draft { revision, roles }, &catalog)?;
    let assessment = impact::assess(&mut tx, &plan, start).await?;
    tx.commit().await.map_err(StoreError::from)?;
    access.recheck(&state.pool).await?;
    let ticket =
        state
            .field_reviews
            .lock()
            .await
            .issue(&owner, id, next.as_deref(), &assessment)?;
    let page = Page {
        impact: assessment.impact,
        ticket,
    };
    access
        .deliver(&state.pool, Json(page).into_response())
        .await
}
