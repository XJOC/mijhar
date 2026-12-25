//! A card that places a saved question: adding one to a dashboard, with the
//! question's filters the dashboard lacks, and moving or sizing it. The
//! card is all that is written; the question's content is its page's.

use bi_store::StoreError;
use bi_store::json_fields::with_filters;
use bi_store::models::{Dashboard, Question};
use bi_store::repos::questions;
use bi_store::repos::widgets::{self, WidgetInput};
use bi_store::widget_rules::{HEIGHTS, WIDTHS};
use serde::Deserialize;

use super::{analytics, build};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::unattended::{check_defaults, require_placement_filters};
use crate::rbac::content::ContentAccess;
use crate::rbac::locks::{filter_change_locked, require_unlocked};
use crate::routes::admin::tabs as tabs_route;
use crate::routes::build::BuildUser;
use crate::routes::input::require;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewPlacement {
    dashboard_id: i64,
    question_id: i64,
    #[serde(default)]
    tab_id: Option<i64>,
    position: i64,
    width: i64,
    height: i64,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Placing {
    /// The card's own question, which does not change.
    question_id: i64,
    #[serde(default)]
    tab_id: Option<i64>,
    position: i64,
    width: i64,
    height: i64,
}

pub(in crate::routes::admin) async fn authorized_question(
    state: &AppState,
    user: &BuildUser,
    id: i64,
) -> Result<Question, AppError> {
    // A matching dashboard filter can mask a protected query during the merge.
    let access = ContentAccess::load(&state.pool, user.user.role, user.perms()).await?;
    if !access.question(id) {
        return Err(AppError::Forbidden);
    }
    let question = match questions::get(&state.pool, id).await {
        Err(StoreError::NotFound) => return Err(AppError::InvalidInput),
        found => found?,
    };
    if user.is_admin() {
        // Even a filter already present on the board belongs to the question.
        super::super::questions::require_admin_sources(
            user,
            question.project_id,
            &question.filters,
        )?;
    } else {
        if !user.access().sees(question.folder_id) {
            return Err(AppError::Forbidden);
        }
        user.used_database(&state.pool, question.project_id).await?;
    }
    // Check the original filters before a same-named board filter masks a child.
    analytics::require_question(&question.visual_config, &question.filters)?;
    Ok(question)
}

/// Returns the new card's id.
pub(super) async fn add(
    state: &AppState,
    browser: &BrowserAccess,
    user: &BuildUser,
    body: NewPlacement,
) -> Result<i64, AppError> {
    let dashboard = user.dashboard(&state.pool, body.dashboard_id).await?;
    let question = authorized_question(state, user, body.question_id).await?;
    let filters = with_filters(&dashboard.filters, &question.filters);
    if !user.is_admin() {
        require_may_add(state, user, &dashboard, &filters).await?;
    }
    require(WIDTHS.contains(&body.width) && HEIGHTS.contains(&body.height))?;
    require_placement_filters(&state.pool, &dashboard, &filters).await?;
    analytics::check_board(&state.pool, dashboard.id, None, &question.visual_config).await?;
    build::Saved::from(&question)
        .check_pivot(state, user)
        .await?;
    let input = WidgetInput::placing(
        question.id,
        body.tab_id,
        body.position,
        body.width,
        body.height,
    );
    browser.recheck(&state.pool).await?;
    let card = question
        .place_on(&state.pool, &dashboard, &input, user.revision(), |p| {
            check_defaults(p, &filters).is_ok()
        })
        .await
        .map_err(tabs_route::refused)?;
    if filters.len() > dashboard.filters.len() {
        state.cache.forget_dashboard(dashboard.id);
    }
    Ok(card.id)
}

/// After checking the question itself, apply the board's locks to the
/// merged filters and check the sources of all newly copied queries.
async fn require_may_add(
    state: &AppState,
    user: &BuildUser,
    dashboard: &Dashboard,
    filters: &[bi_store::json_fields::DashboardFilter],
) -> Result<(), AppError> {
    user.require_values_databases(&filters[dashboard.filters.len()..])?;
    let set = user.require_editable(&state.pool, dashboard.id).await?;
    let written = user.foreign_sql(&state.pool, dashboard.id, &set).await?;
    require_unlocked(filter_change_locked(
        user.user.role,
        user.perms(),
        &set,
        &dashboard.filters,
        filters,
        &written,
    ))
}

/// The place of a saved question's card: building where its dashboard is,
/// under the dashboard's lock and the card's, and nothing of the question.
pub(super) async fn move_card(
    state: &AppState,
    user: &BuildUser,
    id: i64,
    body: Placing,
) -> Result<(), AppError> {
    let found = widgets::get(&state.pool, id).await?;
    user.dashboard(&state.pool, found.widget.dashboard_id)
        .await?;
    if !user.is_admin() {
        build::require_unlocked_card(state, user, &found).await?;
    }
    analytics::require_non_metric(&state.pool, &found.widget).await?;
    analytics::require_question(&found.widget.visual_config, &found.question_filters)?;
    let held = found.widget.question.map(|question| question.id);
    require(
        held == Some(body.question_id)
            && WIDTHS.contains(&body.width)
            && HEIGHTS.contains(&body.height),
    )?;
    let input = WidgetInput::placing(
        body.question_id,
        body.tab_id,
        body.position,
        body.width,
        body.height,
    );
    widgets::update_at(&state.pool, id, &input, user.revision())
        .await
        .map_err(tabs_route::refused)?;
    Ok(())
}
