//! A card as someone who is not an admin may write it (rule 16 of section 7).
//! On a database they use they write what an admin writes, except that the SQL
//! of a question is always the server's. Of a card on any other database only
//! the looks are theirs, and what a database would run stays as saved.

use bi_store::models::{Project, Widget, WidgetInFolder};
use bi_store::repos::widgets;

use super::WidgetUpdate;
use crate::error::AppError;
use crate::rbac::locks::{card_locked, require_unlocked};
use crate::routes::build::{BuildUser, require_no_sql, written};
use crate::state::AppState;

pub(super) async fn new_card(
    state: &AppState,
    builder: &BuildUser,
    dashboard_id: i64,
    fields: WidgetUpdate,
) -> Result<WidgetUpdate, AppError> {
    builder.dashboard(&state.pool, dashboard_id).await?;
    let database = card_database(state, builder, &fields).await?;
    builder.require_editable(&state.pool, dashboard_id).await?;
    written_card(fields, database.as_ref(), None)
}

pub(super) async fn edited_card(
    state: &AppState,
    builder: &BuildUser,
    saved: &WidgetInFolder,
    fields: WidgetUpdate,
) -> Result<WidgetUpdate, AppError> {
    let card = &saved.widget;
    builder.require_folder(saved.folder_id)?;
    // Writing a card takes the database it reads, and the one it is to read.
    let used = |database: Option<i64>| database.is_none_or(|id| builder.uses(id));
    let writes = used(card.project_id) && used(fields.project_id);
    let changed = fields.builder != card.builder || fields.project_id != card.project_id;
    if changed && !writes {
        return Err(AppError::Forbidden);
    }
    let database = if writes {
        card_database(state, builder, &fields).await?
    } else {
        None
    };
    let set = builder
        .require_editable(&state.pool, card.dashboard_id)
        .await?;
    require_unlocked(card_locked(builder.user.role, &set, card.id))?;
    if writes {
        written_card(fields, database.as_ref(), Some(card))
    } else {
        kept_card(fields, card)
    }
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

/// The database a query card names, which the user uses. `None` for a text
/// card, or a card that names none.
async fn card_database(
    state: &AppState,
    builder: &BuildUser,
    fields: &WidgetUpdate,
) -> Result<Option<Project>, AppError> {
    match fields.project_id {
        Some(project_id) if !fields.chart_type.is_text() => {
            Ok(Some(builder.used_database(&state.pool, project_id).await?))
        }
        _ => Ok(None),
    }
}

/// What someone writing a card of a database they use sends: their SQL card
/// and rows source as written, or their question, whose SQL the server writes
/// unless it and its database are those `saved`.
fn written_card(
    mut fields: WidgetUpdate,
    database: Option<&Project>,
    saved: Option<&Widget>,
) -> Result<WidgetUpdate, AppError> {
    let sent_sql = !fields.sql_query.is_empty() || fields.rows_sql.is_some();
    if fields.chart_type.is_text() {
        require_no_sql(sent_sql)?;
        return Ok(fields);
    }
    // No database, no SQL of anyone's.
    let Some(database) = database else {
        require_no_sql(sent_sql)?;
        return Err(AppError::InvalidInput);
    };
    if let Some(def) = &fields.builder {
        require_no_sql(!fields.sql_query.is_empty())?;
        let kept = saved
            .filter(|card| card.builder == fields.builder && card.project_id == fields.project_id);
        fields.sql_query = match kept {
            Some(card) => card.sql_query.clone(),
            None => written(def, database)?,
        };
    }
    Ok(fields)
}

/// Of a card on a database the user does not use, the looks are theirs: what a
/// database would run is sent as nothing and stays as saved, and so does the
/// click that runs or filters by it.
fn kept_card(mut fields: WidgetUpdate, card: &Widget) -> Result<WidgetUpdate, AppError> {
    require_no_sql(!fields.sql_query.is_empty() || fields.rows_sql.is_some())?;
    fields.sql_query.clone_from(&card.sql_query);
    fields.rows_sql.clone_from(&card.rows_sql);
    fields.visual_config.click = card.visual_config.click;
    Ok(fields)
}
