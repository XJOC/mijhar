//! A card as someone who is not an admin may write it (rule 16 of section 7):
//! a text card, or a question the server writes the SQL of. What they send as
//! the SQL of a card is nothing; this puts there what the card should run, so
//! the rest of a save treats their card like any other.

use bi_store::models::{Project, Widget, WidgetInFolder};
use bi_store::repos::widgets;

use super::WidgetUpdate;
use crate::error::AppError;
use crate::rbac::locks::{card_locked, database_locked, require_unlocked};
use crate::routes::build::{BuildUser, require_no_sql, require_saved_expressions, written};
use crate::routes::input::require;
use crate::state::AppState;

pub(super) async fn new_card(
    state: &AppState,
    builder: &BuildUser,
    dashboard_id: i64,
    mut fields: WidgetUpdate,
) -> Result<WidgetUpdate, AppError> {
    builder.dashboard(&state.pool, dashboard_id).await?;
    let database = question_database(state, builder, &fields).await?;
    builder.require_editable(&state.pool, dashboard_id).await?;
    require_nothing_written(&fields, None)?;
    if !fields.chart_type.is_text() {
        fields.sql_query = asked(&fields, database.as_ref())?;
    }
    Ok(fields)
}

/// Empty SQL and a missing rows source mean "as saved". A SQL card keeps its
/// query and its database; a question keeps its SQL until it or its database
/// changes.
pub(super) async fn edited_card(
    state: &AppState,
    builder: &BuildUser,
    saved: &WidgetInFolder,
    mut fields: WidgetUpdate,
) -> Result<WidgetUpdate, AppError> {
    let card = &saved.widget;
    builder.require_folder(saved.folder_id)?;
    let sql_card = !card.chart_type.is_text() && card.builder.is_none();
    let changed = fields.builder != card.builder || fields.project_id != card.project_id;
    // The admin's query runs where the admin put it.
    if sql_card && fields.project_id != card.project_id {
        return Err(AppError::Forbidden);
    }
    let database = if !sql_card && changed {
        question_database(state, builder, &fields).await?
    } else {
        None
    };
    let set = builder
        .require_editable(&state.pool, card.dashboard_id)
        .await?;
    let role = builder.user.role;
    require_unlocked(card_locked(role, &set, card.id))?;
    require_unlocked(database_locked(
        role,
        card.rows_sql.as_deref(),
        card.project_id,
        fields.project_id,
    ))?;
    require_nothing_written(&fields, Some(card))?;

    if sql_card {
        require(fields.builder.is_none() && !fields.chart_type.is_text())?;
        fields.sql_query.clone_from(&card.sql_query);
    } else if !fields.chart_type.is_text() {
        require(fields.builder.is_some())?;
        fields.sql_query = if changed {
            asked(&fields, database.as_ref())?
        } else {
            card.sql_query.clone()
        };
    }
    if !fields.chart_type.is_text() {
        fields.rows_sql.clone_from(&card.rows_sql);
        // A click opens the admin's rows source, and on their SQL card filters
        // the board by their query: theirs to turn on or off.
        if sql_card || card.rows_sql.is_some() {
            fields.visual_config.click = card.visual_config.click;
        }
    }
    Ok(fields)
}

/// A card may be deleted: the user builds where it is, and nothing locks it.
pub(super) async fn require_removable(
    state: &AppState,
    builder: &BuildUser,
    id: i64,
) -> Result<(), AppError> {
    let found = widgets::get(&state.pool, id).await?;
    builder.require_folder(found.folder_id)?;
    let card = found.widget;
    let set = builder
        .require_editable(&state.pool, card.dashboard_id)
        .await?;
    require_unlocked(card_locked(builder.user.role, &set, card.id))
}

/// The database a question is made or changed on, which the user browses.
/// `None` when the card names none, or asks nothing.
async fn question_database(
    state: &AppState,
    builder: &BuildUser,
    fields: &WidgetUpdate,
) -> Result<Option<Project>, AppError> {
    match fields.project_id {
        Some(project_id) if !fields.chart_type.is_text() => {
            Ok(Some(builder.browsable(&state.pool, project_id).await?))
        }
        _ => Ok(None),
    }
}

/// The SQL of the question a query card holds; one without a question or a
/// database is not a card a builder can write.
fn asked(fields: &WidgetUpdate, database: Option<&Project>) -> Result<String, AppError> {
    let (def, database) = fields
        .builder
        .as_ref()
        .zip(database)
        .ok_or(AppError::InvalidInput)?;
    written(def, database)
}

/// No SQL in the card, none behind a click, and no expression but those the
/// `saved` card has, kept on its database and table.
fn require_nothing_written(fields: &WidgetUpdate, saved: Option<&Widget>) -> Result<(), AppError> {
    require_no_sql(!fields.sql_query.is_empty() || fields.rows_sql.is_some())?;
    require_saved_expressions(fields.builder.as_ref(), fields.project_id, saved)
}
