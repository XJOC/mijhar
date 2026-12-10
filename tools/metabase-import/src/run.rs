//! Plans an export against the mijhar database and, when asked, writes it.

use bi_store::repos::projects as project_repo;
use sqlx::SqlitePool;

use crate::classify::Targets;
use crate::export::Export;
use crate::plan::{self, Existing, Plan};
use crate::store::{self, StoreStepError};
use crate::{ImportError, Options, mailings, projects};

/// Plans against the database, and with `apply` writes the new projects, the
/// folders, the saved questions and then the dashboards. The plan is made
/// twice then: the first time the new projects have placeholder ids, which
/// says which of them a question moves into; the second has their real ids,
/// so no placeholder is written. More folders or saved questions than mijhar
/// holds stop it before the first write.
pub(crate) async fn import(options: &Options, export: &Export) -> Result<Plan, ImportError> {
    let pool = bi_store::db::open(&options.db)
        .await
        .map_err(ImportError::Open)?;
    let mut targets = store::targets(&pool, &options.maps).await?;
    let known = project_repo::list(&pool)
        .await
        .map_err(StoreStepError::from)?;
    let mut resolved = projects::resolve(export, &targets, &known);
    targets.extend(resolved.targets());
    let (mut plan, existing) = planned(&pool, export, &targets).await?;
    plan.folders.check(existing.held)?;
    plan.questions.check(existing.saved)?;
    resolved.mark_used(&plan);
    plan.mailed = mailed(&pool, export, &plan).await?;
    if options.apply {
        store::create_projects(&pool, &mut resolved)
            .await
            .map_err(StoreStepError::from)?;
        targets.extend(resolved.targets());
        let (mut written, existing) = planned(&pool, export, &targets).await?;
        written.mailed = mailed(&pool, export, &written).await?;
        store::apply(&pool, &mut written, &existing).await?;
        mailings::apply(&pool, &written.mailed).await?;
        plan = written;
    }
    pool.close().await;
    plan.projects = resolved;
    Ok(plan)
}

/// The alerts and reports of `plan`, from what mijhar holds before it is
/// written.
async fn mailed(
    pool: &SqlitePool,
    export: &Export,
    plan: &Plan,
) -> Result<mailings::Mailed, ImportError> {
    let state = mailings::state(pool, &plan.boards).await?;
    Ok(mailings::plan(export, plan, &state))
}

async fn planned(
    pool: &SqlitePool,
    export: &Export,
    targets: &Targets,
) -> Result<(Plan, Existing), ImportError> {
    let existing = store::existing(pool, targets)
        .await
        .map_err(StoreStepError::from)?;
    Ok((plan::plan(export, targets, &existing), existing))
}
