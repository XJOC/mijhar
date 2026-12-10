//! `/admin/widgets`. The list is `GET /dashboards/:id`. A widget stays on the
//! dashboard it was created on. Its SQL is stored as written; `server-query`
//! checks it when it runs. What someone who is not an admin may write of one
//! is in `build`.

mod build;

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::StoreError;
use bi_store::builder::BuilderDef;
use bi_store::json_fields::{Click, VisualConfig};
use bi_store::models::{ChartType, Widget};
use bi_store::repos::projects;
use bi_store::repos::widgets::{self, WidgetInput};
use bi_store::widget_rules::{HEIGHTS, WIDTHS, content_fits, visual_config_fits};
use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::rbac::Reader;
use crate::routes::admin::tabs as tabs_route;
use crate::routes::build::BuildUser;
use crate::routes::input::{JsonBody, PathParams, require};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct WidgetBody {
    id: i64,
    dashboard_id: i64,
    /// `null` on a dashboard without tabs.
    tab_id: Option<i64>,
    title: String,
    chart_type: ChartType,
    /// Admins only. The field is left out, not `null`, for everyone else.
    #[serde(skip_serializing_if = "Option::is_none")]
    sql_query: Option<String>,
    /// The text of a text or heading card, for everyone who opens the
    /// dashboard; `null` for every other type.
    body: Option<String>,
    visual_config: VisualConfig,
    /// Admins only, like `sql_query`: left out for everyone else. The inner
    /// `None` is a card without a rows source, written as `null`.
    #[serde(skip_serializing_if = "Option::is_none")]
    rows_sql: Option<Option<String>>,
    /// Whether a click on a mark can open rows: a rows source exists and the
    /// card's click setting is not `off`. Everyone who opens the board gets
    /// it, so the browser decides what is clickable without the SQL.
    rows: bool,
    position: i64,
    width: i64,
    height: i64,
    /// The card's cell on the four columns, both `null` until its tab is
    /// arranged.
    col: Option<i64>,
    row: Option<i64>,
    /// The database the widget reads from; `null` for a text or heading
    /// card, which reads none.
    project_id: Option<i64>,
    /// For admins and those who build here: the definition, or `null` for a
    /// SQL card. The field is left out, not `null`, for everyone else.
    #[serde(skip_serializing_if = "Option::is_none")]
    builder: Option<Option<BuilderDef>>,
    /// For a builder who is not an admin: an alert keeps them off the card.
    #[serde(skip_serializing_if = "Option::is_none")]
    locked: Option<bool>,
    /// Admins only, on cards that run a query: how many alerts the card has.
    #[serde(skip_serializing_if = "Option::is_none")]
    alerts: Option<CardAlerts>,
}

/// What the dashboard shows beside a card that has alerts.
#[derive(Debug, Clone, Copy, Default, Serialize)]
pub struct CardAlerts {
    count: i64,
    met: i64,
    failed: i64,
}

impl From<bi_store::repos::alerts::CardAlerts> for CardAlerts {
    fn from(found: bi_store::repos::alerts::CardAlerts) -> Self {
        Self {
            count: found.count,
            met: found.met,
            failed: found.failed,
        }
    }
}

impl WidgetBody {
    /// The SQL of a card is the admin's alone; its builder definition is for
    /// whoever builds on its dashboard.
    pub fn new(widget: Widget, reader: Reader) -> Self {
        let for_admin = reader == Reader::Admin;
        Self {
            id: widget.id,
            dashboard_id: widget.dashboard_id,
            tab_id: widget.tab_id,
            title: widget.title,
            chart_type: widget.chart_type,
            sql_query: for_admin.then_some(widget.sql_query),
            body: widget.body,
            rows: widget.rows_sql.is_some() && widget.visual_config.click != Some(Click::Off),
            rows_sql: for_admin.then_some(widget.rows_sql),
            visual_config: widget.visual_config,
            position: widget.position,
            width: widget.width,
            height: widget.height,
            col: widget.place.map(|place| place.col),
            row: widget.place.map(|place| place.row),
            project_id: widget.project_id,
            builder: (reader != Reader::Viewer).then_some(widget.builder),
            locked: None,
            alerts: None,
        }
    }

    /// Says whether something locks the card for the builder who reads it.
    pub fn with_lock(mut self, locked: bool) -> Self {
        self.locked = Some(locked);
        self
    }

    pub fn id(&self) -> i64 {
        self.id
    }

    /// Fills the alert counts of a card that runs a query; `found` is the
    /// dashboard's counts, and a card with none has zeros.
    pub fn with_alerts(mut self, found: &[bi_store::repos::alerts::CardAlerts]) -> Self {
        if !self.chart_type.is_text() {
            let own = found.iter().find(|c| c.widget_id == self.id);
            self.alerts = Some(own.map_or_else(CardAlerts::default, |c| (*c).into()));
        }
        self
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewWidget {
    dashboard_id: i64,
    title: String,
    chart_type: ChartType,
    sql_query: String,
    visual_config: VisualConfig,
    position: i64,
    width: i64,
    height: i64,
    #[serde(default)]
    project_id: Option<i64>,
    #[serde(default)]
    tab_id: Option<i64>,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    rows_sql: Option<String>,
    /// Missing or `null` means a card written as SQL.
    #[serde(default)]
    builder: Option<BuilderDef>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WidgetUpdate {
    title: String,
    chart_type: ChartType,
    sql_query: String,
    visual_config: VisualConfig,
    position: i64,
    width: i64,
    height: i64,
    /// The database a query card reads; missing or `null` for a text card.
    #[serde(default)]
    project_id: Option<i64>,
    /// Missing or `null` means no tab, which only a dashboard without tabs allows.
    #[serde(default)]
    tab_id: Option<i64>,
    #[serde(default)]
    body: Option<String>,
    /// Missing or `null` means no rows source.
    #[serde(default)]
    rows_sql: Option<String>,
    /// Missing or `null` detaches the card from the builder.
    #[serde(default)]
    builder: Option<BuilderDef>,
}

impl NewWidget {
    /// The dashboard the card goes on, and the card itself.
    fn split(self) -> (i64, WidgetUpdate) {
        let fields = WidgetUpdate {
            title: self.title,
            chart_type: self.chart_type,
            sql_query: self.sql_query,
            visual_config: self.visual_config,
            position: self.position,
            width: self.width,
            height: self.height,
            project_id: self.project_id,
            tab_id: self.tab_id,
            body: self.body,
            rows_sql: self.rows_sql,
            builder: self.builder,
        };
        (self.dashboard_id, fields)
    }
}

impl WidgetUpdate {
    fn validate(self) -> Result<WidgetInput, AppError> {
        let input = WidgetInput {
            title: self.title,
            chart_type: self.chart_type,
            sql_query: self.sql_query,
            visual_config: self.visual_config,
            position: self.position,
            width: self.width,
            height: self.height,
            project_id: self.project_id,
            tab_id: self.tab_id,
            body: self.body,
            rows_sql: self.rows_sql,
            builder: self.builder,
        };
        require(
            WIDTHS.contains(&input.width)
                && HEIGHTS.contains(&input.height)
                && visual_config_fits(input.chart_type, &input.visual_config)
                && content_fits(&input),
        )?;
        Ok(input)
    }
}

/// A project that does not exist is a bad value in the body, not a missing
/// entity: the store alone would answer `not_found`, like a missing
/// dashboard or widget. Shared by the widget and dashboard routes.
pub(super) async fn project_must_exist(state: &AppState, project_id: i64) -> Result<(), AppError> {
    match projects::get(&state.pool, project_id).await {
        Ok(_) => Ok(()),
        Err(StoreError::NotFound) => Err(AppError::InvalidInput),
        Err(other) => Err(other.into()),
    }
}

/// The saved widget as the routes answer it to whoever saved it.
async fn saved(state: &AppState, user: &BuildUser, id: i64) -> Result<Json<WidgetBody>, AppError> {
    let found = widgets::get_with_builder(&state.pool, id).await?;
    let reader = if user.writes_sql() {
        Reader::Admin
    } else {
        Reader::Builder
    };
    Ok(Json(WidgetBody::new(found.widget, reader)))
}

pub async fn create(
    user: BuildUser,
    State(state): State<AppState>,
    JsonBody(body): JsonBody<NewWidget>,
) -> Result<(StatusCode, Json<WidgetBody>), AppError> {
    let (dashboard_id, mut fields) = body.split();
    if !user.writes_sql() {
        fields = build::new_card(&state, &user, dashboard_id, fields).await?;
    }
    let input = fields.validate()?;
    if let Some(project_id) = input.project_id {
        project_must_exist(&state, project_id).await?;
    }
    let widget = widgets::create(&state.pool, dashboard_id, &input)
        .await
        .map_err(tabs_route::refused)?;
    let body = saved(&state, &user, widget.id).await?;
    Ok((StatusCode::CREATED, body))
}

pub async fn update(
    user: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(mut fields): JsonBody<WidgetUpdate>,
) -> Result<Json<WidgetBody>, AppError> {
    if !user.writes_sql() {
        let card = widgets::get_with_builder(&state.pool, id).await?;
        fields = build::edited_card(&state, &user, &card, fields).await?;
    }
    let input = fields.validate()?;
    // A missing widget is `not_found` before its project is looked at, as it
    // was when the widget's dashboard was read first.
    widgets::get(&state.pool, id).await?;
    if let Some(project_id) = input.project_id {
        project_must_exist(&state, project_id).await?;
    }
    let widget = widgets::update(&state.pool, id, &input)
        .await
        .map_err(tabs_route::refused)?;
    state.cache.forget_widget(id);
    saved(&state, &user, widget.id).await
}

pub async fn delete(
    user: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    if !user.writes_sql() {
        build::require_removable(&state, &user, id).await?;
    }
    widgets::delete(&state.pool, id).await?;
    state.cache.forget_widget(id);
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests;
