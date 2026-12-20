//! A period is specific to the private dashboard that owns its date pair.

pub(crate) mod calendar;
mod run;
mod source;
mod sql;
#[cfg(test)]
mod tests;

use bi_store::StoreError;
use bi_store::json_fields::{DashboardFilter, PeriodConfig};
use bi_store::models::Widget;
use bi_store::repos::widgets::WidgetInput;
use bi_store::repos::{locks, permissions};

pub(crate) use self::run::run;
use self::source::Daily;
use crate::dates;
use crate::error::AppError;
use crate::query;
use crate::query::filters::{self, FilterValues};
use crate::rbac::locks::require_unlocked;
use crate::routes::build::BuildUser;
use crate::routes::input::require;
use crate::state::AppState;

/// Called after authoring locks and before the revision-checked write. A
/// presentation-only edit cannot introduce, change or strip the date scope.
pub(crate) async fn validate(
    state: &AppState,
    user: &BuildUser,
    dashboard_id: i64,
    saved: Option<&Widget>,
    input: &WidgetInput,
) -> Result<(), AppError> {
    if input.visual_config.period.is_none()
        && saved.is_none_or(|card| card.visual_config.period.is_none())
    {
        return Ok(());
    }
    let board = user.dashboard(&state.pool, dashboard_id).await?;
    if let Some(card) = saved {
        require(card.dashboard_id == dashboard_id && card.question.is_none())?;
        if card.project_id.is_some_and(|id| !user.uses(id)) {
            return Err(AppError::Forbidden);
        }
    }
    if input.visual_config.period.is_none() {
        return Ok(());
    }
    let id = input.project_id.ok_or(AppError::InvalidInput)?;
    let database = user.used_database(&state.pool, id).await?;
    private(state, dashboard_id, saved.map(|card| card.id)).await?;
    let daily = Daily::check(input, &board.filters)?;
    check_defaults(daily.period, &board.filters)?;
    let source = query::runnable_source(state, &database)?;
    let recheck = async {
        let mut conn = state.pool.acquire().await.map_err(StoreError::from)?;
        permissions::require_revision(&mut conn, user.revision()).await?;
        Ok(())
    };
    daily.verify(state, &source, recheck).await?;
    Ok(())
}

async fn private(
    state: &AppState,
    dashboard_id: i64,
    widget_id: Option<i64>,
) -> Result<(), AppError> {
    let held = locks::of_dashboard(&state.pool, dashboard_id).await?;
    require_unlocked(
        held.public_link
            || held.schedule
            || held
                .alert_cards
                .iter()
                .any(|a| Some(a.widget_id) == widget_id),
    )
}

fn check_defaults(period: &PeriodConfig, defined: &[DashboardFilter]) -> Result<(), AppError> {
    // Some dashboards require an explicit selection at run time.
    let mut defaults = FilterValues::new();
    for filter in defined {
        if filter.name == period.from || filter.name == period.to {
            require(filter.accepts_defaults(&filter.default_values))?;
            if !filter.default_values.is_empty() {
                defaults.insert(filter.name.clone(), filter.default_values.clone());
            }
        }
    }
    if !defaults.is_empty() {
        require(defaults.len() == 2)?;
        let now = dates::now();
        let offset = calendar::offset(&period.time_zone)?;
        let resolved = filters::resolve_relative(defined, &defaults, now, offset)?;
        calendar::plan(period, &resolved, now)?;
    }
    Ok(())
}
