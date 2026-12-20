//! Only signed dashboard JSON runs reach the calculation. A missing or
//! revoked publication must never turn a placement back into a SQL card.

use bi_engine::limits::Output;
use bi_store::StoreError;
use bi_store::models::{ChartType, Dashboard, Widget};
use bi_store::repos::catalog::{self, MetricUse};
use bi_store::repos::{dashboards, widgets};
use sqlx::SqlitePool;

use super::{Publication, calculation, require_private, source, visual};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::rbac::{self, content::ContentAccess};
use crate::routes::access::grants_and_folders;
use crate::routes::filter_values::check_board;
use crate::state::AppState;

/// Classify before any cache lookup, including in channels that cannot run
/// a metric. The reference survives withdrawal of the original question.
pub(crate) async fn is_metric(pool: &SqlitePool, widget: &Widget) -> Result<bool, AppError> {
    let mut conn = pool.acquire().await.map_err(StoreError::from)?;
    if catalog::metric_use_in(&mut conn, widget.id)
        .await?
        .is_some()
    {
        marker(widget)?;
        return Ok(true);
    }
    if !widget.chart_type.is_text() && widget.sql_query.trim().is_empty() {
        return Err(AppError::Conflict);
    }
    Ok(false)
}

fn marker(widget: &Widget) -> Result<(), AppError> {
    if widget.chart_type != ChartType::Kpi
        || widget.question.is_some()
        || widget.project_id.is_none()
        || !widget.sql_query.is_empty()
        || widget.builder.is_some()
        || widget.rows_sql.is_some()
        || widget.body.is_some()
    {
        return Err(AppError::Conflict);
    }
    Ok(())
}

#[derive(PartialEq)]
struct Reference {
    board: Dashboard,
    placement: MetricUse,
    published: Publication,
}

impl Reference {
    async fn load(pool: &SqlitePool, widget: &Widget) -> Result<Self, AppError> {
        marker(widget)?;
        // Ordinary widget reads omit builder_json. A hidden replacement
        // builder must fail exactly as a replacement SQL string would.
        let found = widgets::get_with_builder(pool, widget.id).await?;
        if found.widget != *widget || !found.question_filters.is_empty() {
            return Err(AppError::Conflict);
        }
        let mut tx = pool.begin().await.map_err(StoreError::from)?;
        let board = dashboards::get(&mut *tx, widget.dashboard_id).await?;
        let placement = catalog::metric_use_in(&mut tx, widget.id)
            .await?
            .ok_or(AppError::Conflict)?;
        let published = Publication::load(&mut tx, placement.metric_id)
            .await
            .map_err(|error| match error {
                AppError::Store(StoreError::NotFound) => AppError::Conflict,
                other => other,
            })?;
        if found.folder_id != board.folder_id
            || widget.project_id != Some(published.model.project_id)
            || widget.visual_config != visual(&published.metric.formula.unit)?
        {
            return Err(AppError::Conflict);
        }
        tx.commit().await.map_err(StoreError::from)?;
        Ok(Self {
            board,
            placement,
            published,
        })
    }

    async fn check(
        &self,
        state: &AppState,
        browser: &BrowserAccess,
        values: &FilterValues,
    ) -> Result<(), AppError> {
        let pool = &state.pool;
        let user = &browser.user;
        let (perms, folders) = grants_and_folders(pool, user.role, user.id).await?;
        let access = ContentAccess::load(pool, user.role, &perms).await?;
        if !access.dashboard(self.board.id) || !access.question(self.published.model.question_id) {
            return Err(AppError::Forbidden);
        }
        rbac::run_check(user.role, &folders, self.board.folder_id, None)?;
        check_board(state, user, self.board.id, values).await?;
        // Adding a delivery channel advances the write revision only.
        {
            let mut conn = pool.acquire().await.map_err(StoreError::from)?;
            require_private(&mut conn, self.board.id).await?;
        }
        browser.recheck(pool).await
    }
}

/// The caller authorizes the card, holds the query slot, and guards delivery.
/// Only the fixed branch and the approved date pair may affect the formula.
pub(crate) async fn run(
    state: &AppState,
    access: &BrowserAccess,
    widget: &Widget,
    values: &FilterValues,
) -> Result<Output, AppError> {
    let reference = Reference::load(&state.pool, widget).await?;
    reference.check(state, access, values).await?;
    let published = &reference.published;
    let source = source::published(state, &published.model).await?;
    let bound = calculation::bind(
        &source,
        &published.model,
        &published.metric.formula,
        &reference.placement.bindings,
        &reference.board.filters,
    )?;
    reference.check(state, access, values).await?;
    let output = calculation::run(state, access, &bound, widget.id, values).await?;

    access.recheck(&state.pool).await?;
    if Reference::load(&state.pool, widget).await? != reference
        || source::published(state, &published.model).await? != source
    {
        return Err(AppError::Conflict);
    }
    reference.check(state, access, values).await?;
    Ok(output)
}
