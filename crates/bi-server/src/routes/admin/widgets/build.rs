//! A card or a saved question under the authoring grants (rule 16 of
//! section 7). The server generates builder SQL. Handwritten
//! sources and expressions need full access to the individual database.
//! Of one on any other database only the looks are theirs, and what a database
//! would run stays as saved.

use bi_store::builder::BuilderDef;
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Project, Question, Widget, WidgetInFolder};
use bi_store::repos::widgets;

use super::{WidgetUpdate, analytics};
use crate::error::AppError;
use crate::rbac::locks::{card_locked, require_unlocked};
use crate::routes::build::{BuildUser, require_no_sql, written};
use crate::routes::input::require;
use crate::routes::pivot;
use crate::state::AppState;

/// What a saved card or question holds that a rewrite of it may keep.
#[derive(Debug, Clone, Copy)]
pub(in crate::routes::admin) struct Saved<'a> {
    builder: Option<&'a BuilderDef>,
    project_id: Option<i64>,
    sql_query: &'a str,
    rows_sql: Option<&'a str>,
    chart_type: ChartType,
    visual: &'a VisualConfig,
}

impl<'a> From<&'a Widget> for Saved<'a> {
    fn from(card: &'a Widget) -> Self {
        Self {
            builder: card.builder.as_ref(),
            project_id: card.project_id,
            sql_query: &card.sql_query,
            rows_sql: card.rows_sql.as_deref(),
            chart_type: card.chart_type,
            visual: &card.visual_config,
        }
    }
}

impl<'a> From<&'a Question> for Saved<'a> {
    fn from(question: &'a Question) -> Self {
        Self {
            builder: question.builder.as_ref(),
            project_id: Some(question.project_id),
            sql_query: &question.sql_query,
            rows_sql: question.rows_sql.as_deref(),
            chart_type: question.chart_type,
            visual: &question.visual_config,
        }
    }
}

impl Saved<'_> {
    /// Promotion and placement reuse a question verbatim. Neither operation
    /// can repair a stale or mismatched source by rewriting another card.
    pub(in crate::routes::admin) async fn check_pivot(
        self,
        state: &AppState,
        user: &BuildUser,
    ) -> Result<(), AppError> {
        if self.visual.pivot_levels.is_some() {
            require(self.chart_type == ChartType::Pivot && self.rows_sql.is_none())?;
            let id = self.project_id.ok_or(AppError::InvalidInput)?;
            let project = user.used_database(&state.pool, id).await?;
            let def = self.builder.ok_or(AppError::InvalidInput)?;
            require(pivot::written(state, &project, def, self.visual).await? == self.sql_query)?;
        }
        Ok(())
    }
}

pub(super) async fn new_card(
    state: &AppState,
    builder: &BuildUser,
    dashboard_id: i64,
    fields: WidgetUpdate,
) -> Result<WidgetUpdate, AppError> {
    let database = card_database(state, builder, &fields).await?;
    builder.require_editable(&state.pool, dashboard_id).await?;
    analytics::check_board(&state.pool, dashboard_id, None, &fields.visual_config).await?;
    written_card(state, builder, fields, database.as_ref(), None).await
}

/// An admin can repair an unreadable definition. Only a builder's grants
/// depend on comparing the submitted definition with the stored one.
pub(super) async fn for_edit(
    state: &AppState,
    user: &BuildUser,
    id: i64,
) -> Result<WidgetInFolder, AppError> {
    let card = if user.is_admin() {
        widgets::get(&state.pool, id).await?
    } else {
        widgets::get_with_builder(&state.pool, id).await?
    };
    Ok(card)
}

pub(super) async fn edited_card(
    state: &AppState,
    builder: &BuildUser,
    saved: &WidgetInFolder,
    mut fields: WidgetUpdate,
) -> Result<WidgetUpdate, AppError> {
    let card = &saved.widget;
    let held = Saved::from(card);
    let writes = writes_query(builder, &held, &fields)?;
    let database = if writes {
        card_database(state, builder, &fields).await?
    } else {
        None
    };
    require_unlocked_card(state, builder, saved).await?;
    analytics::check_board(
        &state.pool,
        card.dashboard_id,
        Some(card.id),
        &fields.visual_config,
    )
    .await?;
    if writes {
        written_card(state, builder, fields, database.as_ref(), Some(held)).await
    } else {
        // The client may never have been sent the link. An appearance edit
        // cannot replace it, remove it or point it at another axis.
        let link = &card.visual_config.board_link;
        if fields.visual_config.board_link.is_some() && fields.visual_config.board_link != *link {
            return Err(AppError::Forbidden);
        }
        link.clone_into(&mut fields.visual_config.board_link);
        kept_card(fields, held)
    }
}

/// Dashboard access is checked before the locks so a denial reveals no lock state.
pub(super) async fn require_unlocked_card(
    state: &AppState,
    builder: &BuildUser,
    found: &WidgetInFolder,
) -> Result<(), AppError> {
    let card = &found.widget;
    let set = builder
        .require_editable(&state.pool, card.dashboard_id)
        .await?;
    require_unlocked(card_locked(builder.user.role, &set, card.id))
}

/// Whether the user writes what a database runs for it: writing takes the
/// database it reads, and the one it is to read. Changing the builder question
/// or the database takes that.
pub(in crate::routes::admin) fn writes_query(
    builder: &BuildUser,
    saved: &Saved<'_>,
    fields: &WidgetUpdate,
) -> Result<bool, AppError> {
    let used = |database: Option<i64>| database.is_none_or(|id| builder.uses(id));
    let structured = crate::rbac::structured_card(saved.builder, saved.rows_sql.is_some());
    let protects_sql = saved.project_id.is_some_and(|id| !builder.writes_sql(id)) && !structured;
    let writes = !protects_sql && used(saved.project_id) && used(fields.project_id);
    // Earlier clients echo the original definition. A redacted card omits it.
    let unchanged =
        fields.builder.as_ref() == saved.builder || (protects_sql && fields.builder.is_none());
    let changed = !unchanged
        || fields.project_id != saved.project_id
        || analytics::changed(saved.visual, &fields.visual_config);
    if changed && !writes {
        return Err(AppError::Forbidden);
    }
    Ok(writes)
}

/// The database a query card names, which the user uses. `None` for a text
/// card, or a card that names none.
pub(in crate::routes::admin) async fn card_database(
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
/// and rows source as written, or their builder question, whose SQL the server
/// writes unless it and its database are those `saved`.
pub(in crate::routes::admin) async fn written_card(
    state: &AppState,
    user: &BuildUser,
    mut fields: WidgetUpdate,
    database: Option<&Project>,
    saved: Option<Saved<'_>>,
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
    if !user.writes_sql(database.id) {
        require_no_sql(sent_sql || !fields.builder.as_ref().is_some_and(crate::rbac::structured))?;
    }
    if analytics::regenerate(&fields, saved.map(|held| held.visual)) {
        fields.sql_query = analytics::generate(state, database, &fields, user.is_admin()).await?;
    } else if let Some(def) = &fields.builder {
        require_no_sql(!fields.sql_query.is_empty())?;
        let kept =
            saved.filter(|held| held.builder == Some(def) && held.project_id == fields.project_id);
        fields.sql_query = match kept {
            Some(held) => held.sql_query.to_owned(),
            None => written(def, database)?,
        };
    }
    Ok(fields)
}

/// Of a card on a database the user does not use, the looks are theirs: what a
/// database would run is sent as nothing and stays as saved, and so does the
/// click that runs or filters by it.
pub(in crate::routes::admin) fn kept_card(
    mut fields: WidgetUpdate,
    saved: Saved<'_>,
) -> Result<WidgetUpdate, AppError> {
    require_no_sql(!fields.sql_query.is_empty() || fields.rows_sql.is_some())?;
    if fields.builder.is_none() {
        fields.builder = saved.builder.cloned();
    }
    saved.sql_query.clone_into(&mut fields.sql_query);
    fields.rows_sql = saved.rows_sql.map(str::to_owned);
    fields.visual_config.click = saved.visual.click;
    Ok(fields)
}
