//! `GET /public/:token`: the dashboard a link opens, as its own type.
//!
//! `PublicDashboard` is built field by field and never from the dashboard
//! type, so a field added to a dashboard or a card cannot reach a visitor
//! unless it is added here on purpose.

use axum::Json;
use axum::extract::State;
use axum::response::{IntoResponse, Response};
use bi_store::StoreError;
use bi_store::json_fields::{DashboardFilter, VisualConfig};
use bi_store::models::{ChartType, Dashboard, Layout, Tab, Widget};
use bi_store::repos::public_links;
use bi_store::repos::{dashboards, settings, tabs, widgets};
use serde::Serialize;

use super::open_link;
use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
use crate::query::unattended::{require_independent, require_public_card};
use crate::routes::input::PathParams;
use crate::routes::public::run::saved_filters;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct PublicDashboard {
    title: String,
    description: String,
    layout: Layout,
    filters: Vec<PublicFilter>,
    tabs: Vec<PublicTab>,
    widgets: Vec<PublicWidget>,
}

/// A filter the link fixed, by its title and values. Its name is the name of
/// a SQL variable, which stays with the admin.
#[derive(Debug, Serialize)]
struct PublicFilter {
    label: String,
    values: Vec<String>,
}

#[derive(Debug, Serialize)]
struct PublicTab {
    id: i64,
    name: String,
    position: i64,
}

#[derive(Debug, Serialize)]
struct PublicWidget {
    id: i64,
    tab_id: Option<i64>,
    title: String,
    chart_type: ChartType,
    body: Option<String>,
    visual_config: VisualConfig,
    position: i64,
    width: i64,
    height: i64,
    col: Option<i64>,
    row: Option<i64>,
}

impl PublicDashboard {
    fn new(
        values: &FilterValues,
        layout: Layout,
        dashboard: Dashboard,
        tabs: Vec<Tab>,
        widgets: Vec<Widget>,
    ) -> Self {
        Self {
            filters: shown_filters(values, &dashboard.filters),
            title: dashboard.title,
            description: dashboard.description,
            layout,
            tabs: tabs
                .into_iter()
                .map(|tab| PublicTab {
                    id: tab.id,
                    name: tab.name,
                    position: tab.position,
                })
                .collect(),
            widgets: widgets
                .into_iter()
                .map(|widget| PublicWidget {
                    id: widget.id,
                    tab_id: widget.tab_id,
                    title: widget.title,
                    chart_type: widget.chart_type,
                    body: widget.body,
                    // A public token grants no access to another board or its filter names.
                    visual_config: VisualConfig {
                        board_link: None,
                        ..widget.visual_config
                    },
                    position: widget.position,
                    width: widget.width,
                    height: widget.height,
                    col: widget.place.map(|place| place.col),
                    row: widget.place.map(|place| place.row),
                })
                .collect(),
        }
    }
}

/// The dashboard's filters that have a value in the link, as dates when the
/// link saved them relative. A filter deleted from the dashboard since is
/// not shown.
fn shown_filters(saved: &FilterValues, defined: &[DashboardFilter]) -> Vec<PublicFilter> {
    defined
        .iter()
        .filter_map(|filter| {
            let values: Vec<String> = saved
                .get(&filter.name)?
                .iter()
                .filter(|value| !value.is_empty())
                .cloned()
                .collect();
            (!values.is_empty()).then(|| PublicFilter {
                label: filter.label.clone(),
                values,
            })
        })
        .collect()
}

pub async fn get(
    State(state): State<AppState>,
    PathParams(token): PathParams<String>,
) -> Result<Response, AppError> {
    let access = open_link(&state, &token).await?;
    let link = &access.link;
    let pool = &state.pool;
    // The link has a dashboard because deleting it deletes the link, but a
    // delete between the two reads still answers as a cancelled link.
    let gone = |error: StoreError| match error {
        StoreError::NotFound => AppError::PublicLinkNotFound,
        other => other.into(),
    };
    let dashboard = dashboards::get(pool, link.dashboard_id)
        .await
        .map_err(gone)?;
    let tabs = tabs::list(pool, link.dashboard_id).await?;
    let widgets = widgets::list(pool, link.dashboard_id).await?;
    require_independent(&dashboard.filters).map_err(|_| AppError::PublicLinkNotFound)?;
    for widget in &widgets {
        require_public_card(widget).map_err(|_| AppError::PublicLinkNotFound)?;
    }
    let layout = settings::board_layout(pool).await?;
    // A failed note must not fail the page.
    if let Err(error) = public_links::touch_opened(pool, link.id).await {
        tracing::warn!(link_id = link.id, %error, "public link open not noted");
    }
    let shown = filters::resolve_today(
        &state,
        &dashboard.filters,
        &saved_filters(link, &dashboard.filters),
    )?;
    let page = PublicDashboard::new(&shown, layout, dashboard, tabs, widgets);
    access.deliver(pool, Json(page).into_response()).await
}
