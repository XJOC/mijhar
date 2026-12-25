//! `/admin/widgets`. A widget stays on the dashboard it was created on.
//! `build` checks authoring grants, `place` handles saved questions on a board,
//! and `save` promotes a card to a question.

pub(super) mod analytics;
mod body;
pub(super) mod build;
pub(super) mod place;
mod save;

use axum::Json;
use axum::extract::{FromRequestParts, State};
use axum::http::StatusCode;
use axum::http::request::Parts;
use axum::response::{IntoResponse, Response};
use bi_store::StoreError;
use bi_store::builder::BuilderDef;
use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::projects;
use bi_store::repos::widgets::{self, WidgetInput};
use bi_store::widget_rules::{HEIGHTS, WIDTHS, content_fits, visual_config_fits};
use serde::Deserialize;

pub use self::body::WidgetBody;
use self::place::{NewPlacement, Placing};
pub use self::save::save_as_question;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::rbac::content::ContentAccess;
use crate::routes::admin::tabs as tabs_route;
use crate::routes::board_links;
use crate::routes::build::BuildUser;
use crate::routes::input::{JsonBody, PathParams, require};
use crate::state::AppState;

/// The body of `POST`: a card with content of its own, or the place of a
/// saved question.
#[derive(Debug, Deserialize)]
#[serde(untagged)]
pub enum NewCard {
    Question(NewPlacement),
    Own(Box<NewWidget>),
}

/// The body of `PUT`, in the same two shapes.
#[derive(Debug, Deserialize)]
#[serde(untagged)]
pub enum CardUpdate {
    Question(Placing),
    Own(Box<WidgetUpdate>),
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
    pub(super) title: String,
    pub(super) chart_type: ChartType,
    pub(super) sql_query: String,
    pub(super) visual_config: VisualConfig,
    pub(super) position: i64,
    pub(super) width: i64,
    pub(super) height: i64,
    /// The database a query card reads; missing or `null` for a text card.
    #[serde(default)]
    pub(super) project_id: Option<i64>,
    /// Missing or `null` means no tab, which only a dashboard without tabs allows.
    #[serde(default)]
    pub(super) tab_id: Option<i64>,
    #[serde(default)]
    pub(super) body: Option<String>,
    /// Missing or `null` means no rows source.
    #[serde(default)]
    pub(super) rows_sql: Option<String>,
    /// Missing or `null` detaches the card from the builder.
    #[serde(default)]
    pub(super) builder: Option<BuilderDef>,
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
    pub(super) fn validate_card(self) -> Result<WidgetInput, AppError> {
        self.validate_layout()?;
        self.validate_content()
    }

    fn validate_layout(&self) -> Result<(), AppError> {
        require(
            WIDTHS.contains(&self.width)
                && HEIGHTS.contains(&self.height)
                && visual_config_fits(self.chart_type, &self.visual_config),
        )
    }

    fn validate_content(self) -> Result<WidgetInput, AppError> {
        let input = WidgetInput {
            question_id: None,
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
        require(content_fits(&input))?;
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

pub(crate) struct WidgetWriter(BrowserAccess, BuildUser);

impl FromRequestParts<AppState> for WidgetWriter {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let access = BrowserAccess::from_request_parts(parts, state).await?;
        let user = builder(state, &access).await?;
        Ok(Self(access, user))
    }
}

async fn builder(state: &AppState, access: &BrowserAccess) -> Result<BuildUser, AppError> {
    let mut conn = state.pool.acquire().await.map_err(StoreError::from)?;
    BuildUser::load(&mut conn, access.user.clone()).await
}

async fn saved(
    state: &AppState,
    access: BrowserAccess,
    writer: &BuildUser,
    id: i64,
    status: StatusCode,
) -> Result<Response, AppError> {
    let pool = &state.pool;
    let access = access.after_write(pool).await?;
    let user = builder(state, &access).await?;
    let found = widgets::get_with_builder(pool, id).await?;
    user.require_folder(found.folder_id)?;
    writer.require_folder(found.folder_id)?;
    let mut widget = found.widget;
    let content = ContentAccess::load(pool, user.user.role, user.perms()).await?;
    if !content.dashboard(widget.dashboard_id)
        || widget
            .question
            .as_ref()
            .is_some_and(|q| !content.question(q.id))
    {
        return Err(AppError::Forbidden);
    }
    // A concurrent grant must not expand the answer to the original request.
    let reads_sql = user.reads_sql(widget.project_id) && writer.reads_sql(widget.project_id);
    let sees = |folder| user.access().sees(folder) && writer.access().sees(folder);
    let mut links = board_links::Links::new(pool, user.access(), &content);
    let link = links.saved_link(writer, &user, &mut widget).await;
    let body = Json(WidgetBody::new(widget, user.reader(), reads_sql, sees).with_board_link(link));
    let response = links.protect((status, body).into_response());
    access.deliver(pool, response).await
}

pub async fn create(
    WidgetWriter(access, user): WidgetWriter,
    State(state): State<AppState>,
    JsonBody(body): JsonBody<NewCard>,
) -> Result<Response, AppError> {
    let id = match body {
        NewCard::Question(placement) => place::add(&state, &access, &user, placement).await?,
        NewCard::Own(card) => create_own(&state, &access, &user, *card).await?,
    };
    saved(&state, access, &user, id, StatusCode::CREATED).await
}

/// Admins bypass builder locks, but suspension applies to both the stored
/// source and its replacement. Text cards have no source.
pub(super) fn require_admin_source(user: &BuildUser, project: Option<i64>) -> Result<(), AppError> {
    if project.is_some_and(|id| !user.uses(id) || !user.writes_sql(id)) {
        return Err(AppError::Forbidden);
    }
    Ok(())
}

async fn create_own(
    state: &AppState,
    access: &BrowserAccess,
    user: &BuildUser,
    body: NewWidget,
) -> Result<i64, AppError> {
    let (dashboard_id, fields) = body.split();
    let (dashboard, input) = if user.is_admin() && !analytics::regenerate(&fields, None) {
        let input = fields.validate_card()?;
        require_admin_source(user, input.project_id)?;
        (user.dashboard(&state.pool, dashboard_id).await?, input)
    } else {
        // Builder SQL is generated only after dashboard access and lock checks.
        fields.validate_layout()?;
        if user.is_admin() {
            require_admin_source(user, fields.project_id)?;
        }
        let dashboard = user.dashboard(&state.pool, dashboard_id).await?;
        let input = build::new_card(state, user, dashboard_id, fields)
            .await?
            .validate_content()?;
        (dashboard, input)
    };
    let target = analytics::check_save(state, access, user, &dashboard, None, &input).await?;
    let widget = input
        .create_on(&state.pool, &dashboard, target.as_ref(), user.revision())
        .await
        .map_err(tabs_route::refused)?;
    Ok(widget.id)
}

pub async fn update(
    WidgetWriter(access, user): WidgetWriter,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<CardUpdate>,
) -> Result<Response, AppError> {
    match body {
        CardUpdate::Question(placing) => place::move_card(&state, &user, id, placing).await?,
        CardUpdate::Own(fields) => update_own(&state, &access, &user, id, *fields).await?,
    }
    saved(&state, access, &user, id, StatusCode::OK).await
}

async fn update_own(
    state: &AppState,
    access: &BrowserAccess,
    user: &BuildUser,
    id: i64,
    mut fields: WidgetUpdate,
) -> Result<(), AppError> {
    let card = build::for_edit(state, user, id).await?;
    let dashboard = user
        .dashboard(&state.pool, card.widget.dashboard_id)
        .await?;
    analytics::require_non_metric(&state.pool, &card.widget).await?;
    // A saved question's content is written from its own page.
    if card.widget.question.is_some() {
        if !user.is_admin() {
            build::require_unlocked_card(state, user, &card).await?;
        }
        return Err(AppError::InvalidInput);
    }
    if user.is_admin() {
        require_admin_source(user, card.widget.project_id)?;
        require_admin_source(user, fields.project_id)?;
    }
    if !user.is_admin() || analytics::regenerate(&fields, Some(&card.widget.visual_config)) {
        fields = build::edited_card(state, user, &card, fields).await?;
    }
    let input = fields.validate_card()?;
    let target =
        analytics::check_save(state, access, user, &dashboard, Some(&card.widget), &input).await?;
    input
        .update_on(
            &state.pool,
            &card.widget,
            &dashboard,
            target.as_ref(),
            user.revision(),
        )
        .await
        .map_err(tabs_route::refused)?;
    state.cache.forget_widget(id);
    Ok(())
}

pub async fn delete(
    user: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    let card = widgets::get(&state.pool, id).await?;
    user.dashboard(&state.pool, card.widget.dashboard_id)
        .await?;
    if !user.is_admin() {
        build::require_unlocked_card(&state, &user, &card).await?;
    }
    widgets::delete_at(&state.pool, id, user.revision()).await?;
    state.cache.forget_widget(id);
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests;

#[cfg(test)]
mod delivery_tests;
