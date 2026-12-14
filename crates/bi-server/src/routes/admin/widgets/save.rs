//! `POST /admin/widgets/:id/question`: a card's own question saved in a
//! folder. The card keeps its id, and so its alerts; the dashboard's filters
//! its SQL names are copied to the question.

use axum::Json;
use axum::extract::State;
use bi_engine::template;
use bi_store::json_fields::{DashboardFilter, with_filters};
use bi_store::models::Widget;
use bi_store::repos::{dashboards, questions, widgets};
use serde::Deserialize;

use super::{WidgetBody, build, saved};
use crate::error::AppError;
use crate::routes::admin::dashboards::folder_must_exist;
use crate::routes::build::BuildUser;
use crate::routes::input::{JsonBody, PathParams, require};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SaveBody {
    folder_id: i64,
}

pub async fn save_as_question(
    user: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<SaveBody>,
) -> Result<Json<WidgetBody>, AppError> {
    let found = widgets::get(&state.pool, id).await?;
    if !user.is_admin() {
        user.require_folder(found.folder_id)?;
        user.require_folder(body.folder_id)?;
    }
    let card = &found.widget;
    let dashboard = dashboards::get(&state.pool, card.dashboard_id).await?;
    let named = named_filters(dashboard.filters, card);
    if !user.is_admin() {
        if let Some(project_id) = card.project_id {
            user.used_database(&state.pool, project_id).await?;
            crate::routes::build::require_no_sql(
                !user.writes_sql(project_id)
                    && !crate::rbac::structured_card(
                        card.builder.as_ref(),
                        card.rows_sql.is_some(),
                    ),
            )?;
        }
        user.require_values_databases(&named)?;
        build::require_unlocked_card(&state, &user, &found).await?;
    }
    folder_must_exist(&state, body.folder_id).await?;
    require(!card.chart_type.is_text())?;
    // A period whose other end the SQL does not name is no period.
    let filters = with_filters(&[], &named);
    questions::save_card(&state.pool, id, body.folder_id, &filters).await?;
    saved(&state, &user, id).await
}

/// The dashboard's filters that the card's SQL or rows source names, in the
/// dashboard's order.
fn named_filters(mut filters: Vec<DashboardFilter>, card: &Widget) -> Vec<DashboardFilter> {
    let written = [Some(card.sql_query.as_str()), card.rows_sql.as_deref()];
    filters.retain(|filter| {
        written
            .iter()
            .flatten()
            .any(|sql| template::names(sql).any(|name| name == filter.name))
    });
    filters
}
