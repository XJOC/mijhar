use bi_store::StoreError;
use bi_store::models::Dashboard;
use bi_store::repos::catalog::{self, Model};
use bi_store::repos::{dashboards, locks, permissions, projects, questions, sessions};
use sqlx::{SqliteConnection, SqlitePool};

use super::{require_private, source::Source};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::rbac::content::unprotected_dashboard;
use crate::rbac::locks::{question_lock, require_unlocked};
use crate::routes::build::BuildUser;
use crate::routes::questions::model_source;

/// A linked list cannot retain its membership evidence on a protected board.
/// Adding a private question also adds its database to the dependencies.
pub(super) async fn check_linked(
    pool: &SqlitePool,
    builder: &BuildUser,
    board: &Dashboard,
    project_id: i64,
) -> Result<(), AppError> {
    if board
        .filters
        .iter()
        .any(|filter| filter.depends_on.is_some())
        && (builder.perms().field_sources.contains_key(&project_id)
            || !unprotected_dashboard(pool, board.id).await?)
    {
        return Err(AppError::Forbidden);
    }
    Ok(())
}

pub(super) async fn recheck(
    conn: &mut SqliteConnection,
    browser: &BrowserAccess,
    // The revision the builder was read at, and the folder they build in: the
    // board's own, or the one its copy goes to.
    (revision, folder_id): (i64, i64),
    board: &Dashboard,
    model: &Model,
    source: &Source,
) -> Result<(), AppError> {
    // Bind the protected-content decisions made by dashboard and for_author
    // to this transaction. Unprotected edits also need explicit comparisons.
    permissions::require_revision(conn, revision).await?;
    let session = sessions::find_active(&mut *conn, &browser.review_owner()?)
        .await?
        .filter(|session| session.user == browser.user)
        .ok_or(AppError::Unauthenticated)?;
    let builder = BuildUser::load(conn, session.user).await?;
    let question = questions::get(&mut *conn, model.question_id).await?;
    builder.require_folder(folder_id)?;
    if !builder.access().builds(question.folder_id) || !builder.uses(model.project_id) {
        return Err(StoreError::NotFound.into());
    }
    require_private(conn, board.id).await?;
    let locks = locks::of_question(&mut *conn, question.id).await?;
    require_unlocked(question_lock(builder.user.role, &locks).is_some())?;

    if dashboards::get(&mut *conn, board.id).await? != *board
        || catalog::model(&mut *conn, model.id).await? != *model
        || projects::get(&mut *conn, model.project_id).await? != source.project
        || model_source::definition(question, &source.project).as_ref() != Some(&source.def)
    {
        return Err(AppError::Conflict);
    }
    Ok(())
}
