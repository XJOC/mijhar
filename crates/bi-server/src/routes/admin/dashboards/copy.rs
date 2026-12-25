//! `POST /admin/dashboards/{id}/copy`. Opening a board is enough to read it;
//! copying it also takes being able to write all the copy will hold, each card
//! and filter as if the person were adding it now. One thing missing and
//! nothing is copied.

use axum::extract::State;
use axum::http::StatusCode;
use axum::response::Response;
use bi_store::StoreError;
use bi_store::json_fields::{DashboardFilter, with_filters};
use bi_store::models::Widget;
use bi_store::repos::dashboards::{BoardContent, MetricCopy};
use bi_store::repos::{edit_reviews, permissions};
use serde::Deserialize;
use sqlx::SqlitePool;

use super::{answer, folder_must_exist};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::rbac::content::{ContentAccess, unprotected_dashboard};
use crate::routes::admin::tabs as tabs_route;
use crate::routes::admin::widgets::build::Saved;
use crate::routes::admin::widgets::place::authorized_question;
use crate::routes::admin::widgets::require_admin_source;
use crate::routes::build::{BuildUser, require_no_sql, written};
use crate::routes::catalog::placement::{self, CopiedMetric};
use crate::routes::input::{JsonBody, PathParams, not_blank, require};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CopyRequest {
    folder_id: i64,
    title: String,
}

/// A board as it was judged; only this is written.
pub(crate) struct Checked {
    pub(crate) content: BoardContent,
    pub(crate) metrics: Vec<CopiedMetric>,
}

pub async fn copy(
    browser: BrowserAccess,
    builder: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<CopyRequest>,
) -> Result<Response, AppError> {
    builder.require_folder(body.folder_id)?;
    require(not_blank(&body.title))?;
    let checked = check(&state, &browser, &builder, id, body.folder_id).await?;
    let target = (builder.revision(), body.folder_id);
    let copy = write(&state.pool, &browser, target, &checked, &body.title).await?;
    answer(&state, browser, &builder, copy, StatusCode::CREATED).await
}

async fn check(
    state: &AppState,
    browser: &BrowserAccess,
    builder: &BuildUser,
    id: i64,
    folder_id: i64,
) -> Result<Checked, AppError> {
    if browser.user != builder.user {
        return Err(AppError::Forbidden);
    }
    let pool = &state.pool;
    let content = {
        let mut conn = pool.acquire().await.map_err(StoreError::from)?;
        BoardContent::read(&mut conn, id).await?
    };
    // Opening the board: its folder and its sources. Building there is not asked.
    let readable = ContentAccess::load(pool, builder.user.role, builder.perms()).await?;
    if !builder.access().sees(content.board.folder_id) || !readable.dashboard(id) {
        return Err(AppError::Forbidden);
    }
    folder_must_exist(state, folder_id).await?;
    let metrics = check_content(state, browser, builder, &content, folder_id)
        .await
        .map_err(not_theirs)?;
    browser.recheck(pool).await?;
    Ok(Checked { content, metrics })
}

/// A right missing for something on the board is one answer, which leaves the
/// person on the page they copy from.
fn not_theirs(error: AppError) -> AppError {
    match error {
        AppError::Forbidden | AppError::SqlNotAllowed | AppError::Store(StoreError::NotFound) => {
            AppError::CopyNotAllowed
        }
        other => other,
    }
}

async fn check_content(
    state: &AppState,
    browser: &BrowserAccess,
    builder: &BuildUser,
    content: &BoardContent,
    folder_id: i64,
) -> Result<Vec<CopiedMetric>, AppError> {
    let filters = &content.board.filters;
    check_filters(&state.pool, builder, content.board.id, filters).await?;
    let mut metrics = Vec::new();
    for card in &content.cards {
        let used = content.metric_uses.iter().find(|u| u.widget_id == card.id);
        if let Some(used) = used {
            let checked =
                placement::check_copy(state, browser, builder, filters, folder_id, used).await?;
            metrics.push(checked);
        } else if let Some(saved) = card.question {
            check_saved(state, builder, filters, saved.id).await?;
        } else if let Some(project_id) = card.project_id {
            check_own(state, builder, card, project_id).await?;
        }
    }
    Ok(metrics)
}

/// A values query is SQL. A linked list also cannot be written on a board whose
/// content is protected.
async fn check_filters(
    pool: &SqlitePool,
    builder: &BuildUser,
    id: i64,
    filters: &[DashboardFilter],
) -> Result<(), AppError> {
    builder.require_values_databases(filters)?;
    if filters.iter().all(|f| f.depends_on.is_none()) {
        return Ok(());
    }
    let protected = &builder.perms().field_sources;
    let mut queries = filters.iter().filter_map(|f| f.values_query.as_ref());
    if queries.any(|query| protected.contains_key(&query.project_id))
        || !unprotected_dashboard(pool, id).await?
    {
        return Err(AppError::Forbidden);
    }
    Ok(())
}

/// What putting the question on a board takes today, its own filter queries
/// that the board lacks included.
async fn check_saved(
    state: &AppState,
    builder: &BuildUser,
    board: &[DashboardFilter],
    id: i64,
) -> Result<(), AppError> {
    let question = authorized_question(state, builder, id).await?;
    if !builder.is_admin() {
        let filters = with_filters(board, &question.filters);
        builder.require_values_databases(&filters[board.len()..])?;
    }
    Saved::from(&question).check_pivot(state, builder).await
}

/// A card with content of its own is written anew: authoring on its database,
/// and SQL there unless the server itself would write what it holds.
async fn check_own(
    state: &AppState,
    builder: &BuildUser,
    card: &Widget,
    project_id: i64,
) -> Result<(), AppError> {
    if builder.is_admin() {
        return require_admin_source(builder, Some(project_id));
    }
    let database = builder.used_database(&state.pool, project_id).await?;
    if builder.writes_sql(project_id) {
        return Ok(());
    }
    let def = card.builder.as_ref();
    let structured = crate::rbac::structured_card(def, card.rows_sql.is_some());
    let Some(def) = def.filter(|_| structured) else {
        return Err(AppError::SqlNotAllowed);
    };
    if card.visual_config.pivot_levels.is_some() {
        return Saved::from(card).check_pivot(state, builder).await;
    }
    // An admin may have saved other SQL beside the same definition.
    require_no_sql(written(def, &database)? != card.sql_query)
}

/// All or nothing, under the write lock, and only while the board is still what
/// was checked. `target` is the permission revision and the new folder.
pub(crate) async fn write(
    pool: &SqlitePool,
    browser: &BrowserAccess,
    target: (i64, i64),
    checked: &Checked,
    title: &str,
) -> Result<i64, AppError> {
    let (revision, folder_id) = target;
    let content = &checked.content;
    let mut tx = edit_reviews::begin(pool).await?;
    permissions::require_revision(&mut tx, revision).await?;
    match BoardContent::read(&mut tx, content.board.id).await {
        Ok(current) if current == *content => {}
        Ok(_) | Err(StoreError::NotFound) => return Err(AppError::Conflict),
        Err(other) => return Err(other.into()),
    }
    for metric in &checked.metrics {
        placement::recheck_copy(&mut tx, browser, target, &content.board, metric)
            .await
            .map_err(not_theirs)?;
    }
    // Placing a metric advances the revision, so every check is above this.
    let metrics: Vec<MetricCopy> = checked.metrics.iter().map(CopiedMetric::approval).collect();
    let copy = content
        .copy_into(&mut tx, folder_id, title, &metrics)
        .await
        .map_err(tabs_route::refused)?;
    tx.commit().await.map_err(StoreError::from)?;
    Ok(copy)
}

#[cfg(test)]
mod tests;
