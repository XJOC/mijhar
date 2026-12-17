use axum::Json;
use axum::extract::State;
use axum::response::{IntoResponse, Response};
use bi_store::StoreError;
use serde::Serialize;
use sqlx::{Sqlite, Transaction};
use std::time::Instant;

use super::model::{Catalog, Confirm, Draft, Revoke, Snapshot, Suspend};
use super::reviews::Approval;
use super::{Input, catalog, impact, input, plan, requests, revoke, write};
use crate::auth::{AdminAccess, BrowserAccess};
use crate::error::AppError;
use crate::query;
use crate::routes::input::{PathParams, require};
use crate::state::AppState;

async fn writer(
    state: &AppState,
    access: &BrowserAccess,
) -> Result<Transaction<'static, Sqlite>, AppError> {
    let mut tx = state
        .pool
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(StoreError::from)?;
    access.admin_stamp()?.require(&mut tx).await?;
    Ok(tx)
}

pub(super) async fn confirm(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    body: Input<Confirm>,
) -> Result<Response, AppError> {
    let Confirm {
        revision,
        roles,
        review,
        confirm_losses,
    } = input(body)?;
    let owner = access.review_owner()?;
    let approval = state
        .field_reviews
        .lock()
        .await
        .consume(&owner, id, &review);
    // Report unsupported engines consistently even when no review can exist.
    let before = requests::source(&state, id).await?;
    let approval = approval?;
    require(confirm_losses)?;
    if revision != before.revision {
        return Err(AppError::Conflict);
    }
    let catalog = catalog::for_commit(&state, &access, &before).await?;
    let tx = writer(&state, &access).await?;
    let revision = apply_reviewed(
        tx,
        &state,
        before,
        &Draft { revision, roles },
        &catalog,
        approval,
        Instant::now,
    )
    .await?;
    receipt(&state, access, id, revision).await
}

pub(super) async fn apply_reviewed(
    mut tx: Transaction<'_, Sqlite>,
    state: &AppState,
    before: Snapshot,
    draft: &Draft,
    catalog: &Catalog,
    approval: Approval,
    mut now: impl FnMut() -> Instant,
) -> Result<i64, AppError> {
    approval.check(now())?;
    let current = requests::reload(&mut tx, before).await?;
    // The reviewed draft already passed validation. A lost column or changed
    // decision now requires a new preview, even if the plan cannot be built.
    let plan = plan::build(current, draft, catalog).map_err(|error| match error {
        AppError::InvalidInput => AppError::Conflict,
        other => other,
    })?;
    if impact::assess(&mut tx, &plan, 0).await?.stamp != approval.stamp {
        return Err(AppError::Conflict);
    }
    approval.check(now())?;
    let revision = write::apply(&mut tx, state, &plan).await?;
    approval.check(now())?;
    tx.commit().await.map_err(StoreError::from)?;
    Ok(revision)
}

pub(super) async fn revoke(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    body: Input<Revoke>,
) -> Result<Response, AppError> {
    let removal = input(body)?;
    let mut tx = writer(&state, &access).await?;
    let revision = revoke::revoke(&mut tx, id, &removal).await?;
    tx.commit().await.map_err(StoreError::from)?;
    receipt(&state, access, id, revision).await
}

pub(super) async fn suspend(
    AdminAccess(access): AdminAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    body: Input<Suspend>,
) -> Result<Response, AppError> {
    let suspension = input(body)?;
    let mut tx = writer(&state, &access).await?;
    let revision = revoke::suspend(&mut tx, id, &suspension).await?;
    tx.commit().await.map_err(StoreError::from)?;
    receipt(&state, access, id, revision).await
}

#[derive(Serialize)]
struct Receipt {
    revision: i64,
}

async fn receipt(
    state: &AppState,
    access: BrowserAccess,
    id: i64,
    revision: i64,
) -> Result<Response, AppError> {
    query::forget_project(state, id);
    let current = access.after_write(&state.pool).await?;
    current
        .deliver(&state.pool, Json(Receipt { revision }).into_response())
        .await
}
