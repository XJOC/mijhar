//! A card as someone who is not an admin may write it (rule 16 of section 7):
//! a text card, or a question the server writes the SQL of. What they send as
//! the SQL of a card is nothing; this puts there what the card should run, so
//! the rest of a save treats their card like any other.

use bi_store::builder::BuilderDef;
use bi_store::models::WidgetInFolder;
use bi_store::repos::widgets;

use super::WidgetUpdate;
use crate::error::AppError;
use crate::rbac::locks::{card_locked, require_unlocked};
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
    require_question_database(state, builder, &fields).await?;
    builder.require_editable(&state.pool, dashboard_id).await?;
    require_nothing_written(&fields, None)?;
    if !fields.chart_type.is_text() {
        fields.sql_query = written(fields.builder.as_ref().ok_or(AppError::InvalidInput)?)?;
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
    if sql_card {
        // The admin's query runs where the admin put it.
        if fields.project_id != card.project_id {
            return Err(AppError::Forbidden);
        }
    } else if changed {
        require_question_database(state, builder, &fields).await?;
    }
    let set = builder
        .require_editable(&state.pool, card.dashboard_id)
        .await?;
    require_unlocked(card_locked(builder.user.role, &set, card.id))?;
    require_nothing_written(&fields, card.builder.as_ref())?;

    if sql_card {
        require(fields.builder.is_none() && !fields.chart_type.is_text())?;
        fields.sql_query.clone_from(&card.sql_query);
    } else if !fields.chart_type.is_text() {
        let def = fields.builder.as_ref().ok_or(AppError::InvalidInput)?;
        fields.sql_query = if changed {
            written(def)?
        } else {
            card.sql_query.clone()
        };
    }
    if !fields.chart_type.is_text() {
        fields.rows_sql.clone_from(&card.rows_sql);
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

/// A question is made or changed only on a database the user browses.
async fn require_question_database(
    state: &AppState,
    builder: &BuildUser,
    fields: &WidgetUpdate,
) -> Result<(), AppError> {
    match fields.project_id {
        Some(project_id) if !fields.chart_type.is_text() => {
            builder.require_browse(&state.pool, project_id).await
        }
        _ => Ok(()),
    }
}

/// No SQL in the card, none behind a click, and no expression but those
/// `saved` has.
fn require_nothing_written(
    fields: &WidgetUpdate,
    saved: Option<&BuilderDef>,
) -> Result<(), AppError> {
    require_no_sql(!fields.sql_query.is_empty() || fields.rows_sql.is_some())?;
    require_saved_expressions(fields.builder.as_ref(), saved)
}
