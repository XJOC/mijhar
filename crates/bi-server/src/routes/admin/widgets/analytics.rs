//! A generated view changes the query contract even when the builder is unchanged.

#[cfg(test)]
mod tests;

use bi_store::StoreError;
use bi_store::json_fields::{DashboardFilter, VisualConfig};
use bi_store::models::{ChartType, Dashboard, Project, Question, Widget};
use bi_store::repos::locks;
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::widgets::WidgetInput;
use futures_util::TryStreamExt;
use sha2::{Digest, Sha256};
use sqlx::{SqliteConnection, SqlitePool};

use super::{WidgetUpdate, build, project_must_exist};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::unattended::require_independent;
use crate::rbac::locks::require_unlocked;
use crate::routes::build::{BuildUser, require_no_sql, written};
use crate::routes::catalog::placement;
use crate::routes::input::require;
use crate::routes::{board_links, periods, pivot};
use crate::state::AppState;

fn generated(visual: &VisualConfig) -> bool {
    visual.pivot_levels.is_some() || visual.period.is_some()
}

/// Leaving levels must restore flat SQL, even with the same groups and measures.
pub(in crate::routes::admin) fn regenerate(
    fields: &WidgetUpdate,
    previous: Option<&VisualConfig>,
) -> bool {
    generated(&fields.visual_config)
        || (fields.builder.is_some() && previous.is_some_and(generated))
}

pub(super) fn changed(before: &VisualConfig, after: &VisualConfig) -> bool {
    before.pivot_levels != after.pivot_levels
        || before.period != after.period
        || (generated(before)
            && (before.x != after.x
                || before.y != after.y
                || before.col_col != after.col_col
                || before.money != after.money
                || before.better != after.better))
}

/// The only SQL an admin may echo here is the flat builder's exact output
/// when switching back to an ordinary chart.
pub(super) async fn generate(
    state: &AppState,
    project: &Project,
    fields: &WidgetUpdate,
    admin: bool,
) -> Result<String, AppError> {
    let visual = &fields.visual_config;
    if generated(visual) {
        require_no_sql(!fields.sql_query.is_empty() || fields.rows_sql.is_some())?;
        fields.validate_layout()?;
    }
    let def = fields.builder.as_ref().ok_or(AppError::InvalidInput)?;
    if visual.pivot_levels.is_some() {
        require(fields.chart_type == ChartType::Pivot)?;
        return pivot::written(state, project, def, visual).await;
    }
    let sql = written(def, project)?;
    require_no_sql(!fields.sql_query.is_empty() && (!admin || fields.sql_query != sql))?;
    Ok(sql)
}

pub(super) async fn check_save(
    state: &AppState,
    access: &BrowserAccess,
    user: &BuildUser,
    dashboard: &Dashboard,
    saved: Option<&Widget>,
    input: &WidgetInput,
) -> Result<Option<Dashboard>, AppError> {
    if let Some(project_id) = input.project_id {
        project_must_exist(state, project_id).await?;
    }
    let target = board_links::check_save(&state.pool, user, dashboard, input).await?;
    periods::validate(state, user, dashboard.id, saved, input).await?;
    access.recheck(&state.pool).await?;
    // Schema discovery can outlast an ordinary edit on an unprotected board.
    // Such an edit does not necessarily advance the writer revision.
    if generated(&input.visual_config) || saved.is_some_and(|w| generated(&w.visual_config)) {
        if user.dashboard(&state.pool, dashboard.id).await? != *dashboard {
            return Err(AppError::Conflict);
        }
        if let Some(card) = saved
            && build::for_edit(state, user, card.id).await?.widget != *card
        {
            return Err(AppError::Conflict);
        }
    }
    Ok(target)
}

pub(super) async fn require_non_metric(pool: &SqlitePool, card: &Widget) -> Result<(), AppError> {
    require_unlocked(placement::is_metric(pool, card).await?)
}

pub(in crate::routes::admin) fn require_question(
    visual: &VisualConfig,
    filters: &[DashboardFilter],
) -> Result<(), AppError> {
    require(visual.board_link.is_none() && visual.period.is_none())?;
    require_independent(filters)
}

/// Reports would read the intersections as ordinary rows. An alert on a
/// different card does not depend on this pivot.
pub(super) async fn check_board(
    pool: &SqlitePool,
    dashboard: i64,
    widget: Option<i64>,
    visual: &VisualConfig,
) -> Result<(), AppError> {
    if visual.pivot_levels.is_some() {
        let held = locks::of_dashboard(pool, dashboard).await?;
        require_unmailed(
            held.schedule || held.alert_cards.iter().any(|a| Some(a.widget_id) == widget),
        )?;
    }
    Ok(())
}

fn require_unmailed(mailed: bool) -> Result<(), AppError> {
    if mailed {
        Err(AppError::PivotMailed)
    } else {
        Ok(())
    }
}

pub(in crate::routes::admin) async fn review_placements(
    pool: &SqlitePool,
    saved: &Question,
    visual: &VisualConfig,
) -> Result<Option<[u8; 32]>, AppError> {
    if !generated(visual) && !generated(&saved.visual_config) {
        return Ok(None);
    }
    let mut conn = pool.acquire().await.map_err(StoreError::from)?;
    placement_stamp(&mut conn, saved.id, visual).await.map(Some)
}

/// Read every placement, including trashed boards, without retaining the list.
/// Neither a new placement nor a filter edit necessarily advances write_revision.
async fn placement_stamp(
    conn: &mut SqliteConnection,
    id: i64,
    visual: &VisualConfig,
) -> Result<[u8; 32], AppError> {
    let mut rows = sqlx::query_as::<_, (String, bool)>(
        "SELECT json_array(w.id, w.dashboard_id, w.tab_id, w.position, w.width, w.height,
                           w.grid_col, w.grid_row, d.folder_id, d.trashed_at, d.filters_json),
                EXISTS (SELECT 1 FROM alerts WHERE widget_id = w.id)
                OR EXISTS (SELECT 1 FROM report_schedules WHERE dashboard_id = w.dashboard_id)
         FROM widgets w JOIN dashboards_all d ON d.id = w.dashboard_id
         WHERE w.question_id = ? ORDER BY w.id",
    )
    .bind(id)
    .fetch(conn);
    let mut hash = Sha256::new();
    while let Some((row, mailed)) = rows.try_next().await.map_err(StoreError::from)? {
        require_unmailed(visual.pivot_levels.is_some() && mailed)?;
        hash.update(row.as_bytes());
    }
    Ok(hash.finalize().into())
}

pub(in crate::routes::admin) async fn save_question(
    pool: &SqlitePool,
    saved: &Question,
    input: &QuestionInput,
    reviewed: Option<[u8; 32]>,
    revision: i64,
) -> Result<(Question, Vec<i64>), AppError> {
    let Some(before) = reviewed else {
        return Ok(questions::update_at(pool, saved.id, input, revision).await?);
    };
    // The external schema lookup is over before taking the SQLite writer lock.
    let mut tx = pool
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(StoreError::from)?;
    if placement_stamp(&mut tx, saved.id, &input.visual_config).await? != before {
        return Err(AppError::Conflict);
    }
    Ok(input.update_reviewed(tx, saved, revision).await?)
}
