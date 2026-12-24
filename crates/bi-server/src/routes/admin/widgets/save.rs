//! `POST /admin/widgets/:id/question`: a card's own question saved in a
//! folder. The card keeps its id, and so its alerts; the dashboard's filters
//! its SQL names are copied to the question.

use axum::extract::State;
use axum::http::StatusCode;
use axum::response::Response;
use bi_engine::template;
use bi_store::json_fields::{DashboardFilter, with_filters};
use bi_store::models::Widget;
use bi_store::repos::widgets;
use serde::Deserialize;

use super::{WidgetWriter, analytics, build, saved};
use crate::error::AppError;
use crate::routes::admin::dashboards::folder_must_exist;
use crate::routes::input::{JsonBody, PathParams, require};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SaveBody {
    folder_id: i64,
}

pub async fn save_as_question(
    WidgetWriter(access, user): WidgetWriter,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<SaveBody>,
) -> Result<Response, AppError> {
    let found = widgets::get_with_builder(&state.pool, id).await?;
    let dashboard = user
        .dashboard(&state.pool, found.widget.dashboard_id)
        .await?;
    if !user.is_admin() {
        user.require_folder(body.folder_id)?;
    }
    let card = &found.widget;
    analytics::require_non_metric(&state.pool, card).await?;
    let named = named_filters(&dashboard.filters, card);
    if user.is_admin() {
        super::require_admin_source(&user, card.project_id)?;
    } else if let Some(project_id) = card.project_id {
        user.used_database(&state.pool, project_id).await?;
        // An ordinary card may pair an old builder with hand-written SQL.
        // Only the pivot is regenerated and compared below before promotion.
        let verified_builder = card.visual_config.pivot_levels.is_some()
            && crate::rbac::structured_card(card.builder.as_ref(), card.rows_sql.is_some());
        crate::routes::build::require_no_sql(!user.writes_sql(project_id) && !verified_builder)?;
    }
    user.require_values_databases(&named)?;
    if !user.is_admin() {
        build::require_unlocked_card(&state, &user, &found).await?;
    }
    folder_must_exist(&state, body.folder_id).await?;
    if card.question.is_some() {
        return Err(AppError::Conflict);
    }
    // Promotion keeps the very same visual config in the shared question.
    require(!card.chart_type.is_text())?;
    analytics::require_question(&card.visual_config, &named)?;
    analytics::check_board(&state.pool, dashboard.id, Some(id), &card.visual_config).await?;
    build::Saved::from(card).check_pivot(&state, &user).await?;
    // A period whose other end the SQL does not name is no period.
    let filters = with_filters(&[], &named);
    access.recheck(&state.pool).await?;
    card.save_as_question_at(
        &state.pool,
        &dashboard,
        body.folder_id,
        &filters,
        user.revision(),
    )
    .await?;
    state.cache.forget_widget(id);
    saved(&state, access, &user, id, StatusCode::OK).await
}

/// The dashboard's filters that the card's SQL or rows source names, in the
/// dashboard's order.
fn named_filters(filters: &[DashboardFilter], card: &Widget) -> Vec<DashboardFilter> {
    let written = [Some(card.sql_query.as_str()), card.rows_sql.as_deref()];
    filters
        .iter()
        .filter(|filter| {
            written
                .iter()
                .flatten()
                .any(|sql| template::names(sql).any(|name| name == filter.name))
        })
        .cloned()
        .collect()
}
