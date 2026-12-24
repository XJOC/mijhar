//! Publish the shared definition only after reconciling every placement.
//! The project query never runs while holding SQLite's writer lock.

mod impact;
#[cfg(test)]
#[cfg(feature = "live-db")]
mod live;
mod snapshot;
#[cfg(test)]
mod status_tests;
#[cfg(test)]
mod tests;

use axum::Json;
use axum::extract::State;
use axum::response::{IntoResponse, Response};
use bi_store::StoreError;
use bi_store::models::Role;
use bi_store::repos::catalog::{self, Metric, MetricBindings, Model};
use serde::Serialize;
use sqlx::{Sqlite, SqlitePool, Transaction};

use self::snapshot::Snapshot;
use super::{Apply, Impact, MetricDraft, MetricReview, ModelQuery, calculation, review, source};
use crate::auth::{AdminAccess, BrowserAccess};
use crate::dates;
use crate::error::AppError;
use crate::query::cache;
use crate::rbac;
use crate::routes::build::BuildUser;
use crate::routes::input::{JsonBody, QueryParams, require};
use crate::state::AppState;

pub(crate) async fn list(
    browser: BrowserAccess,
    State(state): State<AppState>,
    QueryParams(query): QueryParams<ModelQuery>,
) -> Result<Response, AppError> {
    require(query.model_id > 0 && query.folder_id > 0)?;
    let pool = &state.pool;
    let model = catalog::model(pool, query.model_id).await?;
    if !model.active {
        return Err(StoreError::NotFound.into());
    }
    let current = source::for_author(
        &state,
        &browser,
        model.question_id,
        model.project_id,
        query.folder_id,
    )
    .await?;
    let metrics = listed_metrics(pool, browser.user.role, &model, &current).await?;
    browser.deliver(pool, Json(metrics).into_response()).await
}

#[derive(Serialize)]
struct ListedMetric {
    #[serde(flatten)]
    metric: Metric,
    #[serde(skip_serializing_if = "Option::is_none")]
    active: Option<bool>,
}

async fn listed_metrics(
    pool: &SqlitePool,
    role: Role,
    model: &Model,
    current: &source::Source,
) -> Result<Vec<ListedMetric>, AppError> {
    current.available(model)?;
    let publisher = rbac::is_admin(role);
    let metrics = {
        let mut conn = pool.acquire().await.map_err(StoreError::from)?;
        catalog::metrics_with_status_in(&mut conn, model.id, publisher).await?
    };
    let empty = MetricBindings::default();
    let mut listed = Vec::with_capacity(metrics.len());
    for (metric, active) in metrics {
        // A publisher must be able to repair fields lost during a model rebind.
        if !publisher {
            calculation::bind(current, model, &metric.formula, &empty, &[])
                .map_err(|_| AppError::Conflict)?;
        }
        listed.push(ListedMetric {
            metric,
            active: (!active).then_some(false),
        });
    }
    Ok(listed)
}

pub(crate) async fn preview(
    AdminAccess(browser): AdminAccess,
    State(state): State<AppState>,
    JsonBody(draft): JsonBody<MetricDraft>,
) -> Result<Response, AppError> {
    let assessment = assess(&state, &browser, &draft).await?;
    let review_id = assessment.issue(&state, &browser, &draft).await?;
    let body = MetricReview {
        review_id,
        uses: assessment.uses,
    };
    browser
        .deliver(&state.pool, Json(body).into_response())
        .await
}

pub(crate) async fn apply(
    AdminAccess(browser): AdminAccess,
    State(state): State<AppState>,
    JsonBody(input): JsonBody<Apply<MetricDraft>>,
) -> Result<Response, AppError> {
    let assessment = assess(&state, &browser, &input.draft).await?;
    let (saved, revision) = assessment
        .publish(&state, &browser, &input.review_id, input.draft)
        .await?;
    let current = browser.after_write(&state.pool).await?;
    if cache::generation(&state.pool).await? != revision {
        return Err(AppError::Conflict);
    }
    current
        .deliver(&state.pool, Json(saved).into_response())
        .await
}

fn validate(draft: &MetricDraft) -> Result<(), AppError> {
    require(
        draft.model_id > 0
            && match draft.id {
                Some(id) => id > 0 && (1..i64::MAX).contains(&draft.revision),
                None => draft.revision == 0,
            },
    )?;
    require(
        !draft.name.is_empty()
            && draft.name.trim() == draft.name
            && draft.name.chars().count() <= 120
            && !draft.name.contains(char::is_control),
    )
}

async fn assess(
    state: &AppState,
    browser: &BrowserAccess,
    draft: &MetricDraft,
) -> Result<Assessment, AppError> {
    validate(draft)?;
    let now = dates::now();
    let mut tx = state.pool.begin().await.map_err(StoreError::from)?;
    let user = BuildUser::load(&mut tx, browser.user.clone()).await?;
    let snapshot = Snapshot::read(&mut tx, draft, now, state.config.utc_offset).await?;
    tx.commit().await.map_err(StoreError::from)?;
    // Check the complete audience before running even the first aggregate.
    // BuildUser shares the protected-content decision across all the boards.
    for placement in &snapshot.placements {
        user.require_folder(placement.folder_id)
            .map_err(|_| AppError::Conflict)?;
        user.require_editable(&state.pool, placement.dashboard_id)
            .await
            .map_err(|_| AppError::Conflict)?;
    }
    let live = snapshot.resolve(state, browser).await?;
    let result = impact::calculate(state, browser, &user, draft, &snapshot, &live, now).await?;
    if snapshot.resolve(state, browser).await? != live {
        return Err(AppError::Conflict);
    }
    Ok(result)
}

#[derive(Serialize)]
struct Assessment {
    revision: i64,
    snapshot: [u8; 32],
    source: [u8; 32],
    // A first publication still has an execution result to bind to its receipt.
    unplaced: Option<(Option<String>, Option<String>, Option<String>)>,
    uses: Vec<Impact>,
}

impl Assessment {
    async fn checked(
        &self,
        state: &AppState,
        browser: &BrowserAccess,
        draft: &MetricDraft,
    ) -> Result<(Transaction<'static, Sqlite>, i64), AppError> {
        let mut tx = review::begin(state, browser, self.revision).await?;
        let snapshot =
            Snapshot::read(&mut tx, draft, dates::now(), state.config.utc_offset).await?;
        let expected = snapshot.placements.iter().map(|p| p.widget_id);
        if snapshot.stamp != self.snapshot
            || self.unplaced.is_some() != snapshot.placements.is_empty()
            || !expected.eq(self.uses.iter().map(|item| item.widget_id))
        {
            return Err(AppError::Conflict);
        }
        Ok((tx, snapshot.model.revision))
    }

    async fn issue(
        &self,
        state: &AppState,
        browser: &BrowserAccess,
        draft: &MetricDraft,
    ) -> Result<String, AppError> {
        let (mut tx, _) = self.checked(state, browser, draft).await?;
        let id = review::issue(&mut tx, browser, review::Draft::Metric(draft), self).await?;
        tx.commit().await.map_err(StoreError::from)?;
        Ok(id)
    }

    async fn publish(
        &self,
        state: &AppState,
        browser: &BrowserAccess,
        id: &str,
        draft: MetricDraft,
    ) -> Result<(Metric, i64), AppError> {
        let (mut tx, revision) = self.checked(state, browser, &draft).await?;
        review::consume(&mut tx, browser, id, review::Draft::Metric(&draft), self).await?;
        let metric = Metric {
            id: draft.id.unwrap_or_default(),
            model_id: draft.model_id,
            revision: draft.revision,
            name: draft.name,
            formula: draft.formula,
        };
        let saved = catalog::save_metric_in(&mut tx, &metric, revision).await?;
        // Pin the receipt to this commit even if another writer finishes
        // between releasing the lock and refreshing the browser credentials.
        let committed = sqlx::query_scalar("SELECT revision FROM field_state WHERE id = 1")
            .fetch_one(&mut *tx)
            .await
            .map_err(StoreError::from)?;
        tx.commit().await.map_err(StoreError::from)?;
        state
            .cache
            .forget_widgets(self.uses.iter().map(|item| item.widget_id).collect());
        Ok((saved, committed))
    }
}
