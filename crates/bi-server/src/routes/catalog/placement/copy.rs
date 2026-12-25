//! A metric card of a board being copied. The copy shows the same metric, so it
//! takes all a placement takes, from the person copying.

use bi_store::StoreError;
use bi_store::json_fields::DashboardFilter;
use bi_store::models::Dashboard;
use bi_store::repos::catalog::MetricUse;
use bi_store::repos::dashboards::MetricCopy;
use sqlx::SqliteConnection;

use super::{Publication, access};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::routes::build::BuildUser;
use crate::routes::catalog::{calculation, source};
use crate::state::AppState;

pub(crate) struct CopiedMetric {
    published: Publication,
    source: source::Source,
}

impl CopiedMetric {
    pub(crate) fn approval(&self) -> MetricCopy {
        MetricCopy {
            metric: self.published.metric.clone(),
            model_revision: self.published.model.revision,
        }
    }
}

/// Reads the live schema of the metric's source, so it runs before the write
/// lock is taken.
pub(crate) async fn check_copy(
    state: &AppState,
    browser: &BrowserAccess,
    builder: &BuildUser,
    filters: &[DashboardFilter],
    folder_id: i64,
    used: &MetricUse,
) -> Result<CopiedMetric, AppError> {
    let published = {
        let mut conn = state.pool.acquire().await.map_err(StoreError::from)?;
        match Publication::load(&mut conn, used.metric_id).await {
            // Stopped since the card was placed.
            Err(AppError::Store(StoreError::NotFound)) => return Err(AppError::Conflict),
            found => found?,
        }
    };
    let model = &published.model;
    if builder.is_admin()
        && (!builder.uses(model.project_id) || !builder.writes_sql(model.project_id))
    {
        return Err(AppError::Forbidden);
    }
    let source = source::for_author(
        state,
        browser,
        model.question_id,
        model.project_id,
        folder_id,
    )
    .await?;
    let formula = &published.metric.formula;
    calculation::bind(&source, model, formula, &used.bindings, filters)?;
    Ok(CopiedMetric { published, source })
}

/// What `check_copy` found, again under the writer lock. `board` is the one
/// being copied.
pub(crate) async fn recheck_copy(
    conn: &mut SqliteConnection,
    browser: &BrowserAccess,
    authorized: (i64, i64),
    board: &Dashboard,
    checked: &CopiedMetric,
) -> Result<(), AppError> {
    let model = &checked.published.model;
    access::recheck(conn, browser, authorized, board, model, &checked.source).await
}

#[cfg(test)]
mod tests;
