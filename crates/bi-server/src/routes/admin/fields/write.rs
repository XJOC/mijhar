mod assistant;
mod channels;
mod grants;
#[cfg(test)]
mod tests;
mod verify;

use super::{
    catalog,
    model::{Grant, Mode, Plan, State},
    snapshot,
};
use crate::{error::AppError, state::AppState};
use bi_store::{
    StoreError,
    repos::{permissions, projects},
};
use sqlx::{Sqlite, SqliteConnection, Transaction};

fn check(ok: bool) -> Result<(), AppError> {
    if ok { Ok(()) } else { Err(AppError::Conflict) }
}

// The caller owns the writer lock and must roll back on any error.
pub(super) async fn apply(
    tx: &mut Transaction<'_, Sqlite>,
    state: &AppState,
    plan: &Plan,
) -> Result<i64, AppError> {
    let before = &plan.before;
    permissions::require_revision(tx, before.write_revision).await?;
    let changes = grants::changes(plan)?;
    if changes == 0 {
        return Ok(before.revision);
    }
    let policies = assistant::capture(tx, plan).await?;
    let generation = before.source_revision.max(1);
    let tag = if before.state != State::Protected {
        let tag = catalog::origin(state, &before.project, generation)?;
        source(tx, plan, generation).await?;
        if let Some(tag) = &tag {
            projects::origin::record_origin_in(tx, before.project.id, generation, tag).await?;
        }
        tag
    } else {
        None
    };
    grants::write(tx, plan).await?;
    assistant::finish(tx, plan, &policies).await?;
    channels::stop(tx, before.state == State::Legacy).await?;
    verify::saved(tx, plan, generation, tag, changes).await
}

async fn source(conn: &mut SqliteConnection, plan: &Plan, generation: i64) -> Result<(), AppError> {
    let query = match plan.before.state {
        State::Legacy => "INSERT INTO field_sources(project_id,source_revision) VALUES(?1,?2)",
        State::Suspended => {
            "UPDATE field_sources SET suspended=0 WHERE project_id=?1 AND source_revision=?2 AND suspended=1"
        }
        State::Protected => return Err(AppError::Conflict),
    };
    let result = sqlx::query(query)
        .bind(plan.before.project.id)
        .bind(generation)
        .execute(conn)
        .await
        .map_err(StoreError::from)?;
    check(result.rows_affected() == 1)
}
